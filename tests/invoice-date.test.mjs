import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/invoiceDate.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { parseInvoiceDate, formatInvoiceDate, formatPurchaseHistoryDate } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

test("already-saved UTC midnight fixture displays Dec 5 across browser timezones", () => {
  const existing = new Date("2026-12-05T00:00:00.000Z");
  const before = process.env.TZ;
  try {
    for (const zone of ["America/Chicago", "America/Los_Angeles", "UTC", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      assert.equal(formatInvoiceDate(existing, "en-US"), "12/5/2026", zone);
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

test("confirmed calendar days preserve their UTC storage and reject rollover dates", () => {
  assert.equal(parseInvoiceDate("2026-12-05").toISOString(), "2026-12-05T00:00:00.000Z");
  assert.equal(parseInvoiceDate("2024-02-29").toISOString(), "2024-02-29T00:00:00.000Z");
  for (const invalid of ["2025-02-29", "2026-04-31", "2026-12-00", "12/05/2026", "2026-12-05T00:00:00Z", ""]) {
    assert.equal(parseInvoiceDate(invalid), null, invalid);
  }
});

test("purchase trend preserves imported invoice days and local event dates", () => {
  const midnight = new Date("2026-12-05T00:00:00.000Z");
  const before = process.env.TZ;
  try {
    process.env.TZ = "America/Chicago";
    assert.equal(formatPurchaseHistoryDate(midnight, "fixture-invoice", "en-US"), "12/5/2026");
    assert.equal(formatPurchaseHistoryDate(midnight, undefined, "en-US"), "12/4/2026");
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});
