import { createHash } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

export function checkPaidEnrollment(uid: string): { perAccount: number; total: number } {
  const unavailable = () => new HttpsError("unavailable", "Paid requests are not available right now.");
  if (process.env.RECIPE_PAID_ENABLED !== "1" || !process.env.RECIPE_RELEASE_CLAUDE_KEY ||
      process.env.RECIPE_LEDGER_DATABASE !== "recipe-quota" ||
      !/^wrkspc_[a-zA-Z0-9]+$/.test(process.env.RECIPE_RELEASE_WORKSPACE_ID ?? "")) throw unavailable();
  if (!process.env.RECIPE_PAID_ALLOWED_UIDS?.split(",").map(s=>s.trim()).includes(uid)) {
    throw new HttpsError("permission-denied", "This account is not enrolled for paid requests.");
  }
  const total = Number(process.env.RECIPE_PAID_TOTAL_MONTH);
  const perAccount = Number(process.env.RECIPE_PAID_PER_USER_MONTH);
  if (!Number.isSafeInteger(total) || total < 1 || total > 100 ||
      !Number.isSafeInteger(perAccount) || perAccount < 1 || perAccount > total) throw unavailable();
  return {perAccount,total};
}

export async function claimRecipeRevision(
  uid: string,
  {perAccount,total}: {perAccount:number;total:number},
  date = new Date(),
): Promise<void> {
  const month = date.toISOString().slice(0,7);
  const digest = createHash("sha256").update(uid).digest("hex");
  let granted: boolean;
  try {
    const db = getFirestore("recipe-quota");
    const global = db.doc(`recipePaidQuota/${month}-global`);
    const owner = db.doc(`recipePaidQuota/${month}-user-${digest}`);
    granted = await db.runTransaction(async tx => {
      const snapshots = await tx.getAll(global,owner);
      const counts = snapshots.map(s => s.exists ? s.get("count") : 0);
      if (counts.some(count => !Number.isSafeInteger(count) || count < 0)) throw new Error("Invalid quota record");
      if (counts[0] >= total || counts[1] >= perAccount) return false;
      tx.set(global,{count:counts[0]+1});
      tx.set(owner,{count:counts[1]+1});
      return true;
    }, {maxAttempts:4});
  } catch {
    throw new HttpsError("unavailable","Paid requests are not available right now.");
  }
  if (!granted) throw new HttpsError("resource-exhausted","The monthly request limit has been reached.");
}
