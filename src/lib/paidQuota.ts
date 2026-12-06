import "server-only";
import { createHash } from "node:crypto";
import { claimQuota } from "@/lib/quotaCore";
import { makeLedger } from "@/lib/quotaFirestore";
import { googleToken } from "@/lib/quotaGoogleAuth";
export async function paidRequestBlock(uid: string): Promise<Response | null> {
  const unavailable = () => Response.json({type:"error",message:"Paid requests are not available right now."},{status:503});
  if (process.env.RECIPE_PAID_ENABLED !== "1" || !process.env.CLAUDE_API_KEY || !/^wrkspc_[a-zA-Z0-9]+$/.test(process.env.RECIPE_RELEASE_WORKSPACE_ID ?? "")) return unavailable();
  if (!process.env.RECIPE_PAID_ALLOWED_UIDS?.split(",").map(s=>s.trim()).includes(uid)) {
    return Response.json({type:"error",message:"This account is not enrolled for paid requests."},{status:403});
  }
  const project = process.env.RECIPE_LEDGER_PROJECT ?? "";
  const db = process.env.RECIPE_LEDGER_DATABASE ?? "";
  const total = Number(process.env.RECIPE_PAID_TOTAL_MONTH);
  const mine = Number(process.env.RECIPE_PAID_PER_USER_MONTH);
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || db !== "recipe-quota" ||
      !Number.isSafeInteger(total) || total < 1 || total > 100 ||
      !Number.isSafeInteger(mine) || mine < 1 || mine > total) return unavailable();
  try {
    const digest = createHash("sha256").update(uid).digest("hex");
    const ledger = makeLedger(project,db,await googleToken());
    if (!await claimQuota(ledger,new Date(),digest,mine,total)) {
      return Response.json({type:"error",message:"The monthly request limit has been reached."},{status:429});
    }
    return null;
  } catch {
    return unavailable();
  }
}
