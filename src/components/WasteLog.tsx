"use client";

import type { WasteLogEntry } from "@/lib/types";

export default function WasteLog({ entries }: { entries: WasteLogEntry[] }) {
  return (
    <div className="rounded border border-black/[.08] bg-white p-6 dark:border-white/[.145] dark:bg-black">
      <h3 className="mb-4 text-sm font-medium text-zinc-700 dark:text-zinc-300">
        Waste log (this week)
      </h3>
      {entries.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          No waste logged this week.
        </p>
      ) : (
        <table role="table" className="rr-card-table w-full text-left text-sm">
          <thead role="rowgroup">
            <tr role="row" className="border-b border-black/[.08] text-zinc-600 dark:border-white/[.145] dark:text-zinc-400">
              <th role="columnheader" scope="col" className="py-2 pr-4">Date</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Item</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Qty</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Reason</th>
              <th role="columnheader" scope="col" className="py-2 pr-4">Cost</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {entries
              .slice()
              .sort((a, b) => b.date.toMillis() - a.date.toMillis())
              .map((entry) => (
                <tr
                  role="row"
                  key={entry.id}
                  className="border-b border-black/[.04] dark:border-white/[.08]"
                >
                  <td role="cell" className="py-2 pr-4">
                    <span className="rr-cell-label" aria-hidden="true">Date</span>
                    <div className="rr-cell-value">
                    {entry.date.toDate().toLocaleDateString()}
                    </div>
                  </td>
                  <td role="cell" className="py-2 pr-4 text-black dark:text-zinc-50">
                    <span className="rr-cell-label" aria-hidden="true">Item</span>
                    <div className="rr-cell-value">
                    {entry.itemName}
                    </div>
                  </td>
                  <td role="cell" className="py-2 pr-4">
                    <span className="rr-cell-label" aria-hidden="true">Quantity</span>
                    <div className="rr-cell-value">
                    {entry.quantity} {entry.unit}
                    </div>
                  </td>
                  <td role="cell" className="py-2 pr-4">
                    <span className="rr-cell-label" aria-hidden="true">Reason</span>
                    <div className="rr-cell-value">{entry.reason}</div>
                  </td>
                  <td role="cell" className="py-2 pr-4">
                    <span className="rr-cell-label" aria-hidden="true">Cost</span>
                    <div className="rr-cell-value">
                    ${entry.costImpact.toFixed(2)}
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
