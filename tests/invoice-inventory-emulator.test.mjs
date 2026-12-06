import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth";
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer,
  getFirestore, setDoc, Timestamp, writeBatch,
} from "firebase/firestore";

const projectId = "demo-restaurant-recipe";
assert.equal(process.env.GCLOUD_PROJECT, projectId, "Only the disposable demo project is supported.");
function port(name) {
  const found = /^(?:127\.0\.0\.1|localhost):(\d+)$/.exec(process.env[name] ?? "");
  assert.ok(found, name + " must be running on loopback.");
  return Number(found[1]);
}
const authPort = port("FIREBASE_AUTH_EMULATOR_HOST");
const firestorePort = port("FIRESTORE_EMULATOR_HOST");
const root = fileURLToPath(new URL("../", import.meta.url));
const cache = join(root, "node_modules", ".cache");
mkdirSync(cache, { recursive: true });
const temp = mkdtempSync(join(cache, "invoice-emulator-"));
after(() => rmSync(temp, { recursive: true, force: true }));

const dbShim = 'export const db = null;';
writeFileSync(join(temp, "firebase.mjs"), dbShim);
for (const file of ["invoiceImport", "inventoryActions", "costAnalysis", "costUnitNormalization", "invoiceSchema"]) {
  const source = readFileSync(join(root, "src", "lib", file + ".ts"), "utf8");
  const normalized = source
    .replaceAll(/"@\/lib\/(firebase|invoiceImport)"/g, '"./$1.mjs"')
    .replaceAll('"./costUnitNormalization"', '"./costUnitNormalization.mjs"');
  const { outputText } = ts.transpileModule(normalized, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  writeFileSync(join(temp, file + ".mjs"), outputText);
}
const { importInvoiceStock } = await import(pathToFileURL(join(temp, "inventoryActions.mjs")));
const { invoiceLineNeedsReview } = await import(pathToFileURL(join(temp, "invoiceImport.mjs")));
const { comparableUnitCost, summarizeInventory, computePriceTrend } =
  await import(pathToFileURL(join(temp, "costAnalysis.mjs")));

const apps = [];
after(async () => { await Promise.all(apps.map(deleteApp)); });
async function kitchen(name) {
  const app = initializeApp({ apiKey: "fake-emulator-only", projectId }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", firestorePort);
  const { user } = await createUserWithEmailAndPassword(auth, `${name}@example.test`, "Fictional-test-only-123");
  const restaurantId = "fictional-" + name;
  const batch = writeBatch(db);
  batch.set(doc(db, "restaurants", restaurantId), { ownerId: user.uid });
  batch.set(doc(db, "users", user.uid), { restaurantId });
  await batch.commit();
  return { db, restaurantId, user };
}
const line = (itemName, quantity, unit, unitPrice, lineCost = quantity * unitPrice) =>
  ({ itemName, quantity, unit, unitPrice, lineCost });
const selectable = (...lines) => lines.map((lineIndex) => ({ lineIndex, ingredientId: "potatoes" }));

test("signed-in Firestore: recipe save, all-or-nothing import, exact-once replay and restaurant separation", async () => {
  const { db, restaurantId, user } = await kitchen("own");
  const other = await kitchen("other");
  const base = doc(db, "restaurants", restaurantId);
  const snapshot = (name) => getDocsFromServer(collection(base, name));
  const counts = async () => [(await snapshot("inventory")).size, (await snapshot("costHistory")).size];
  const recipe = doc(db, "recipes", "fictional-potato-recipe");
  await setDoc(recipe, { restaurantId, createdBy: user.uid, name: "Fictional potatoes", costPerPortion: 1, servings: 2 });
  assert.equal((await getDocFromServer(recipe)).data().costPerPortion, 1);

  const invoice = doc(base, "invoices", "fictional-purchase");
  const fixture = { status: "confirmed", inventoryImportVersion: 1, supplier: "Fictional Supplier",
    invoiceDate: Timestamp.fromDate(new Date("2026-12-05T12:00:00Z")),
    lineItems: [line("Potatoes", 2, "lb", 4), line("Potatoes", 16, "oz", .25), line("Potatoes", 1, "case", 40)] };
  await setDoc(invoice, fixture);
  await assert.rejects(importInvoiceStock(restaurantId, invoice.id, [
    { lineIndex: 0, ingredientId: "potatoes" }, { lineIndex: 1, ingredientId: "" },
  ], db), /Invalid purchase/);
  assert.deepEqual(await counts(), [0, 0]);

  const firstTwo = selectable(0, 1);
  const concurrent = await Promise.all([
    importInvoiceStock(restaurantId, invoice.id, firstTwo, db),
    importInvoiceStock(restaurantId, invoice.id, firstTwo, db),
  ]);
  assert.deepEqual(concurrent.map(r => r.added).sort(), [0, 2]);
  assert.deepEqual(await counts(), [2, 2]);
  const [a, b] = (await snapshot("inventory")).docs.map(d => d.data());
  assert.equal(summarizeInventory([a, b]).totalValue, 12);
  assert.equal(summarizeInventory([a, b]).topCostDrivers[0].quantity, 3);

  assert.deepEqual(await importInvoiceStock(restaurantId, invoice.id, firstTwo, db), { added: 0, alreadyImported: 2 });
  await assert.rejects(importInvoiceStock(restaurantId, invoice.id, selectable(2), other.db), { code: "permission-denied" });
  assert.deepEqual(await importInvoiceStock(restaurantId, invoice.id, selectable(1, 2), db), { added: 1, alreadyImported: 1 });
  assert.deepEqual(await counts(), [3, 3]);
  assert.equal(summarizeInventory((await snapshot("inventory")).docs.map(d => d.data())).topCostDrivers[0].quantity, null);

  // Removing a stock record does not undo the purchase receipt or enable a duplicate replay.
  const { deleteDoc } = await import("firebase/firestore");
  await deleteDoc(doc(base, "inventory", "invoice-fictional-purchase-0"));
  assert.deepEqual(await importInvoiceStock(restaurantId, invoice.id, selectable(0), db), { added: 0, alreadyImported: 1 });
  assert.deepEqual(await counts(), [2, 3]);

  const discounted = doc(base, "invoices", "discount");
  await setDoc(discounted, { ...fixture, lineItems: [line("Potatoes", 10, "lb", 4, 35)] });
  await assert.rejects(importInvoiceStock(restaurantId, discounted.id, selectable(0), db), /Review the invoice amounts/);
  assert.deepEqual(await counts(), [2, 3]);
  const old = doc(base, "invoices", "old");
  await setDoc(old, { ...fixture, inventoryImportVersion: null });
  await assert.rejects(importInvoiceStock(restaurantId, old.id, selectable(0), db), /newly verified/);
  assert.deepEqual(await counts(), [2, 3]);
});

test("price trends exclude undocumented packs and legacy units rather than inventing a change", () => {
  assert.equal(comparableUnitCost(.25, "oz", "lb"), 4);
  assert.equal(comparableUnitCost(40, "case", "lb"), null);
  assert.equal(comparableUnitCost(40, undefined, "lb"), null);
  assert.equal(invoiceLineNeedsReview(line("Potatoes", 10, "lb", 4, 35)), true);
  const trend = computePriceTrend([
    { date: new Date("2026-10-15"), costPerUnit: 4 },
    { date: new Date("2026-12-05"), costPerUnit: comparableUnitCost(.25, "oz", "lb") },
  ], new Date("2026-12-06"));
  assert.equal(trend.direction, "stable");
  assert.equal(trend.avg30d, 4);
});

test("OCR upload cap leaves room for JSON and rejects a larger or malformed body", async () => {
  const { MAX_INVOICE_FILE_BYTES, invoicePayloadIssue } =
    await import(pathToFileURL(join(temp, "invoiceSchema.mjs")));
  const allowed = Buffer.alloc(MAX_INVOICE_FILE_BYTES).toString("base64");
  assert.ok(Buffer.byteLength(JSON.stringify({ base64Data: allowed, mimeType: "application/pdf" })) < 4_500_000);
  assert.equal(invoicePayloadIssue(allowed), null);
  const oversized = Buffer.alloc(MAX_INVOICE_FILE_BYTES + 1).toString("base64");
  assert.equal(invoicePayloadIssue(oversized), "too-large");
  assert.equal(invoicePayloadIssue(Buffer.alloc(4 * 1024 * 1024).toString("base64")), "too-large");
  assert.equal(invoicePayloadIssue("%%%="), "invalid");
  assert.equal(invoicePayloadIssue("TQ=="), null);
});
