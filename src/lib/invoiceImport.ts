import type { InvoiceLineItem } from "@/lib/types";

export type InvoiceStockSelection = { lineIndex: number; ingredientId: string };

export function invoiceLineKey(invoiceId: string, lineIndex: number): string {
  if (!invoiceId || invoiceId.includes("/") || !Number.isSafeInteger(lineIndex) || lineIndex < 0) {
    throw new Error("Invalid invoice line reference.");
  }
  return `invoice-${invoiceId}-${lineIndex}`;
}

/** Don't silently choose how to account for discounts/adjustments. */
export function invoiceLineNeedsReview(line: InvoiceLineItem): boolean {
  const computed = line.quantity * line.unitPrice;
  return !Number.isFinite(line.quantity) || line.quantity <= 0 ||
    !line.unit?.trim() || !line.itemName?.trim() ||
    !Number.isFinite(line.unitPrice) || line.unitPrice < 0 ||
    !Number.isFinite(line.lineCost) || line.lineCost < 0 || !Number.isFinite(computed) ||
    Math.abs(Math.round(computed * 100) - Math.round(line.lineCost * 100)) > 1;
}
