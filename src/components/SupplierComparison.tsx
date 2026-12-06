"use client";

import type { SupplierSummary } from "@/lib/costAnalysis";

export default function SupplierComparison({
  suppliers,
}: {
  suppliers: SupplierSummary[];
}) {
  return (
    <div className="rounded border border-black/[.08] bg-white p-6 dark:border-white/[.145] dark:bg-black">
      <h3 className="mb-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
        Supplier comparison
      </h3>
      {suppliers.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          No active inventory yet.
        </p>
      ) : (
        <table role="table" className="rr-card-table w-full text-left text-sm">
          <thead role="rowgroup">
            <tr role="row" className="border-b border-black/[.08] text-zinc-600 dark:border-white/[.145] dark:text-zinc-400">
              <th role="columnheader" scope="col" className="py-2 pr-4">Supplier</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Items</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Avg cost/item</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {suppliers
              .slice()
              .sort((a, b) => b.avgCostPerItem - a.avgCostPerItem)
              .map((s) => (
                <tr
                  role="row"
                  key={s.supplier}
                  className="border-b border-black/[.04] dark:border-white/[.08]"
                >
                  <td role="cell" className="py-2 pr-4 text-black dark:text-zinc-50">
                    <span className="rr-cell-label" aria-hidden="true">Supplier</span>
                    <div className="rr-cell-value">
                    {s.supplier}
                    </div>
                  </td>
                  <td role="cell" className="py-2 pr-4">
                    <span className="rr-cell-label" aria-hidden="true">Items</span>
                    <div className="rr-cell-value">{s.itemCount}</div>
                  </td>
                  <td role="cell" className="py-2 pr-4">
                    <span className="rr-cell-label" aria-hidden="true">Avg. cost/item</span>
                    <div className="rr-cell-value">
                    ${s.avgCostPerItem.toFixed(2)}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
