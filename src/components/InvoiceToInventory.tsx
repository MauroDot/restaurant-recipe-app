"use client";

import { useState } from "react";
import { importInvoiceStock } from "@/lib/inventoryActions";
import { invoiceLineNeedsReview } from "@/lib/invoiceImport";
import type { Ingredient, Invoice } from "@/lib/types";

function suggestMatch(itemName: string, ingredients: Ingredient[]): string {
  const needle = itemName.trim().toLowerCase();
  if (!needle) return "";
  const match = ingredients.find((ing) => {
    const name = ing.name.toLowerCase();
    return name.includes(needle) || needle.includes(name);
  });
  return match?.id ?? "";
}

export default function InvoiceToInventory({
  invoice,
  restaurantId,
  ingredients,
  onDone,
}: {
  invoice: Invoice;
  restaurantId: string;
  ingredients: Ingredient[];
  onDone: () => void;
}) {
  const [checked, setChecked] = useState<boolean[]>(
    invoice.lineItems.map((line) => !invoiceLineNeedsReview(line))
  );
  const [matches, setMatches] = useState<string[]>(
    invoice.lineItems.map((li) => suggestMatch(li.itemName, ingredients))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ added: number; alreadyImported: number } | null>(null);

  const anyCheckedUnmatched = invoice.lineItems.some(
    (_, i) => checked[i] && !matches[i]
  );
  const anyChecked = checked.some(Boolean);

  async function handleAddSelected() {
    setError(null);
    setSubmitting(true);
    try {
      if (!invoice.id) throw new Error("Invoice must be saved first.");
      const rows = invoice.lineItems.flatMap((_, lineIndex) =>
        checked[lineIndex] ? [{ lineIndex, ingredientId: matches[lineIndex] }] : []
      );
      setResult(await importInvoiceStock(restaurantId, invoice.id, rows));
    } catch {
      setError("Couldn't add items to inventory. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="rounded border border-black/[.08] bg-white p-6 dark:border-white/[.145] dark:bg-black">
        <p className="mb-4 text-sm text-black dark:text-zinc-50">
          Added {result.added} {result.added === 1 ? "item" : "items"} to inventory.
          {result.alreadyImported > 0 && ` Already imported: ${result.alreadyImported}.`}
        </p>
        <button
          onClick={onDone}
          disabled={submitting}
          className="h-10 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-[#383838] dark:hover:bg-[#ccc]"
        >
          Done
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded border border-black/[.08] bg-white p-6 dark:border-white/[.145] dark:bg-black">
      <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
        Quick add to inventory
      </h3>

      <div className="overflow-x-auto">
        <table role="table" className="rr-card-table w-full text-left text-sm">
          <thead role="rowgroup">
            <tr role="row" className="border-b border-black/[.08] text-zinc-600 dark:border-white/[.145] dark:text-zinc-400">
              <th role="columnheader" scope="col" className="py-2 pr-4"><span className="sr-only">Import</span></th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Parsed item</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Qty</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Match to ingredient</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {invoice.lineItems.map((li, i) => (
              <tr
                role="row"
                key={i}
                className="border-b border-black/[.04] dark:border-white/[.08]"
              >
                <td role="cell" className="py-2 pr-4">
                  <span className="rr-cell-label" aria-hidden="true">Import</span>
                  <div className="rr-cell-value">
                  <input
                    type="checkbox"
                    aria-label={`Import ${li.itemName}`}
                    disabled={submitting || invoiceLineNeedsReview(li)}
                    checked={checked[i]}
                    onChange={(e) =>
                      setChecked((c) =>
                        c.map((v, idx) => (idx === i ? e.target.checked : v))
                      )
                    }
                  />
                  </div>
                </td>
                <td role="cell" className="py-2 pr-4 text-black dark:text-zinc-50">
                  <span className="rr-cell-label" aria-hidden="true">Parsed item</span>
                  <div className="rr-cell-value">
                  {li.itemName}
                  {invoiceLineNeedsReview(li) && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      Needs review: confirm the quantity, unit price, and printed line total before adding stock.
                    </p>
                  )}
                  </div>
                </td>
                <td role="cell" className="py-2 pr-4">
                  <span className="rr-cell-label" aria-hidden="true">Quantity</span>
                  <div className="rr-cell-value">
                  {li.quantity} {li.unit}
                  </div>
                </td>
                <td role="cell" className="py-2 pr-4">
                  <span className="rr-cell-label" aria-hidden="true">Ingredient</span>
                  <div className="rr-cell-value">
                  <select
                    aria-label={`Ingredient for ${li.itemName}`}
                    disabled={submitting || invoiceLineNeedsReview(li)}
                    value={matches[i]}
                    onChange={(e) =>
                      setMatches((m) =>
                        m.map((v, idx) => (idx === i ? e.target.value : v))
                      )
                    }
                    className="rounded border border-black/[.08] bg-transparent px-2 py-1 text-black dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
                  >
                    <option value="">Select ingredient…</option>
                    {ingredients
                      .slice()
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.name}
                        </option>
                      ))}
                  </select>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          onClick={handleAddSelected}
          disabled={submitting || !anyChecked || anyCheckedUnmatched}
          className="h-10 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-[#383838] disabled:opacity-50 dark:hover:bg-[#ccc]"
        >
          {submitting ? "Adding…" : "Add Selected Items to Inventory"}
        </button>
        <button
          onClick={onDone}
          disabled={submitting}
          className="h-10 rounded-full border border-black/[.08] px-5 text-sm font-medium hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a]"
        >
          Skip
        </button>
      </div>
    </div>
  );
}
