// Invoice dates are calendar days. Firestore stores them at UTC midnight so
// existing invoices can be read consistently without a migration.
export function parseInvoiceDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const parsed = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null;
  return parsed;
}

export function formatInvoiceDate(value: Date, locale?: string): string {
  return value.toLocaleDateString(locale, { timeZone: "UTC" });
}

// An imported line inherits the invoice's UTC calendar day. Other purchase
// records may represent real instants; leave their local display unchanged.
export function formatPurchaseHistoryDate(value: Date, invoiceId?: string, locale?: string): string {
  return invoiceId ? formatInvoiceDate(value, locale) : value.toLocaleDateString(locale);
}
