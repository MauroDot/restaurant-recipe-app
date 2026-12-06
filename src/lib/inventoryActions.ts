import {
  Timestamp, collection, doc, runTransaction, serverTimestamp, writeBatch,
  type Firestore,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { invoiceLineKey, invoiceLineNeedsReview, type InvoiceStockSelection } from "@/lib/invoiceImport";
import type { Invoice } from "@/lib/types";

export type AddInventoryPurchaseInput = {
  restaurantId: string;
  ingredientId: string;
  itemName: string;
  quantity: number;
  unit: string;
  costPerUnit: number;
  supplier: string;
  dateReceived: Timestamp;
  expiryDate?: Timestamp | null;
};

function purchaseData(input: AddInventoryPurchaseInput) {
  if (!input.ingredientId || !input.itemName?.trim() || !input.unit?.trim() ||
    !Number.isFinite(input.quantity) || input.quantity <= 0 ||
    !Number.isFinite(input.costPerUnit) || input.costPerUnit < 0) {
    throw new Error("Invalid purchase quantity, unit, or cost.");
  }
  return {
    inventory: {
      ingredientId: input.ingredientId, itemName: input.itemName,
      quantity: input.quantity, unit: input.unit, costPerUnit: input.costPerUnit,
      supplier: input.supplier, dateReceived: input.dateReceived,
      expiryDate: input.expiryDate ?? null, status: "active",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    },
    history: {
      ingredientId: input.ingredientId, date: input.dateReceived,
      costPerUnit: input.costPerUnit, unit: input.unit,
      supplier: input.supplier, quantity: input.quantity,
    },
  };
}

export async function addInventoryPurchase(input: AddInventoryPurchaseInput): Promise<void> {
  const inventoryRef = doc(collection(db, "restaurants", input.restaurantId, "inventory"));
  const historyRef = doc(collection(db, "restaurants", input.restaurantId, "costHistory"));
  const data = purchaseData(input);
  const batch = writeBatch(db);
  batch.set(inventoryRef, data.inventory);
  batch.set(historyRef, data.history);
  await batch.commit();
}

/** One commit for the selected lines; history is the append-only import receipt. */
export async function importInvoiceStock(
  restaurantId: string,
  invoiceId: string,
  selected: InvoiceStockSelection[],
  firestore: Firestore = db
): Promise<{ added: number; alreadyImported: number }> {
  if (!selected.length || selected.length > 200 ||
    new Set(selected.map((row) => row.lineIndex)).size !== selected.length) {
    throw new Error("Select between 1 and 200 distinct lines.");
  }
  const keys = selected.map((row) => invoiceLineKey(invoiceId, row.lineIndex));
  const root = doc(firestore, "restaurants", restaurantId);
  const invoiceRef = doc(root, "invoices", invoiceId);

  return runTransaction(firestore, async (tx) => {
    const invoiceSnap = await tx.get(invoiceRef);
    if (!invoiceSnap.exists()) throw new Error("The saved invoice is missing.");
    const invoice = invoiceSnap.data() as Invoice;
    if (invoice.status !== "confirmed" || invoice.inventoryImportVersion !== 1) {
      throw new Error("Quick add is available only for newly verified invoices.");
    }
    const history = await Promise.all(keys.map((key) => tx.get(doc(root, "costHistory", key))));
    const pending = selected.flatMap((row, index) => {
      if (history[index].exists()) return [];
      const line = invoice.lineItems[row.lineIndex];
      if (!line || invoiceLineNeedsReview(line)) throw new Error("Review the invoice amounts before adding stock.");
      return [{ row, line, index }];
    });
    for (const { row, line, index } of pending) {
      const source = { invoiceId, invoiceLineIndex: row.lineIndex };
      const data = purchaseData({
        restaurantId, ingredientId: row.ingredientId, itemName: line.itemName,
        quantity: line.quantity, unit: line.unit, costPerUnit: line.unitPrice,
        supplier: invoice.supplier,
        dateReceived: invoice.invoiceDate ?? invoice.createdAt ?? Timestamp.now(),
      });
      tx.set(doc(root, "inventory", keys[index]), { ...data.inventory, ...source });
      tx.set(history[index].ref, { ...data.history, ...source });
    }
    return { added: pending.length, alreadyImported: selected.length - pending.length };
  });
}
