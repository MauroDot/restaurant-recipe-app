import type { Ledger } from "./quotaCore";

export const TESTER_RECIPE_LIMIT = 20;
export const TESTER_MAX_ATTEMPTS = 10;
export const TESTER_BODY_BYTES = 24_000;
export const TESTER_MAX_OUTPUT = 4096;
export const TESTER_MODEL = "claude-haiku-5-5";
export const TESTER_BATCH_HEADER = "x-recipe-batch-schema";
export const TESTER_BATCH_VALUE = "sized-v1";

// Fixed, non-identifying grant ID: editing environment config never refills it.
const grantKey = "tester-recipes-v1-reserved";
const attemptKey = "tester-recipes-v1-provider-attempts";
type Identity = { uid: string; email: string | null; emailVerified: boolean };
export function testerEligibility(identity: Identity, configuredEmail: string | undefined, ownerUids: string | undefined) {
  if (ownerUids?.split(",").map(s => s.trim()).includes(identity.uid)) return "outside";
  const expected = configuredEmail?.trim().toLowerCase();
  if (!expected || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expected) || identity.email?.toLowerCase() !== expected) return "outside";
  return identity.emailVerified ? "eligible" : "verify";
}

function count(value: number, max: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw Error("Invalid grant state");
}

export async function reserveTesterBatch(ledger: Ledger): Promise<2 | 3 | null> {
  for (let i = 0; i < 4; i++) {
    const [reserved, attempted] = await Promise.all([ledger.read(grantKey), ledger.read(attemptKey)]);
    count(reserved.count, TESTER_RECIPE_LIMIT);
    count(attempted.count, TESTER_MAX_ATTEMPTS);
    if (reserved.count === TESTER_RECIPE_LIMIT || attempted.count === TESTER_MAX_ATTEMPTS) return null;
    const remaining = TESTER_RECIPE_LIMIT - reserved.count;
    // All valid sequences use 3s and one final 2. Refunds never leave a single slot.
    if (remaining === 1) throw Error("Unexpected grant remainder");
    const size = remaining === 2 ? 2 : 3;
    if (await ledger.commit([
      { key: grantKey, count: reserved.count + size, version: reserved.version },
      { key: attemptKey, count: attempted.count + 1, version: attempted.version },
    ]) === "committed") return size;
  }
  throw Error("Tester grant could not be reserved safely");
}

// Rollback only a known failed request, once. A billed attempt is never restored.
export async function restoreFailedTesterBatch(ledger: Ledger, size: 2 | 3) {
  for (let i = 0; i < 4; i++) {
    const used = await ledger.read(grantKey);
    count(used.count, TESTER_RECIPE_LIMIT);
    if (used.count < size) throw Error("Invalid tester rollback");
    if (await ledger.commit([{key: grantKey, count: used.count - size, version: used.version}]) === "committed") return;
  }
  throw Error("Tester grant could not be restored safely");
}
