export type Counter = { count: number; version?: string };
export type Write = { key: string; count: number; version?: string };
export type Ledger = {
  read(key: string): Promise<Counter>;
  commit(writes: Write[]): Promise<"committed" | "conflict">;
};
export async function claimQuota(ledger: Ledger, date: Date, account: string, perAccount: number, total: number) {
  const month = date.toISOString().slice(0, 7);
  const keys = [`${month}-global`, `${month}-user-${account}`];
  for (let attempt = 0; attempt < 4; attempt++) {
    const counters = await Promise.all(keys.map(key => ledger.read(key)));
    if (counters.some(c => !Number.isSafeInteger(c.count) || c.count < 0)) throw new Error("Invalid quota counter");
    if (counters[0].count >= total || counters[1].count >= perAccount) return false;
    const result = await ledger.commit(counters.map((c, i) => ({key: keys[i], count: c.count + 1, version: c.version})));
    if (result === "committed") return true;
  }
  throw new Error("Quota cannot be reserved safely");
}
