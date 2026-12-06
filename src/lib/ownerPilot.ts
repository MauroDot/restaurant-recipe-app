import "server-only";
import { createHash } from "node:crypto";
import { claimQuota } from "@/lib/quotaCore";
import { makeLedger } from "@/lib/quotaFirestore";
import { googleToken } from "@/lib/quotaGoogleAuth";
import type { VerifiedIdToken } from "@/lib/verifyIdToken";

export const ownerPilotActive = () =>
  process.env.RENDER === "true" &&
  process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400" &&
  process.env.RECIPE_OWNER_INVOICE_PILOT === "1" &&
  process.env.RECIPE_PILOT_GATE !== "1" &&
  process.env.RECIPE_PAID_ENABLED !== "1";

export async function ownerPilotBlock(identity: VerifiedIdToken, mimeType: string, b64: string): Promise<Response | null> {
  const error = (status: number) => Response.json({type:"error"}, {status,headers:{"Cache-Control":"no-store"}});
  const owner = process.env.RECIPE_MIGRATION_OWNER_EMAIL?.trim().toLowerCase();
  if (!owner || !identity.emailVerified || identity.email?.trim().toLowerCase() !== owner) return error(403);
  if (mimeType !== "application/pdf" ||
      createHash("sha256").update(Buffer.from(b64,"base64")).digest("hex") !==
      "0e6d60383ae86d283d2f07b1e553263a6568bbc40dc35679b920dc5b9b9aab7a") return error(400);
  if (!process.env.RECIPE_OWNER_PILOT_CLAUDE_KEY) return error(503);
  try {
    const ledger = makeLedger("restaurant-app-test1","recipe-quota",await googleToken(),undefined,"migrationSmoke-owner-invoice-v1");
    return await claimQuota(ledger,new Date("2099-12-01T00:00:00Z"),createHash("sha256").update(identity.uid).digest("hex"),1,1)
      ? null : error(429);
  } catch {
    return error(503);
  }
}

export const recipePilotActive = () =>
  process.env.RENDER === "true" &&
  process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400" &&
  process.env.RECIPE_OWNER_GENERATION_PILOT === "1" &&
  process.env.RECIPE_OWNER_INVOICE_PILOT !== "1" &&
  process.env.RECIPE_PILOT_GATE !== "1" &&
  process.env.RECIPE_PAID_ENABLED !== "1";

export async function recipePilotBlock(identity: VerifiedIdToken, payload: unknown) {
  const owner = process.env.RECIPE_MIGRATION_OWNER_EMAIL?.trim().toLowerCase();
  if (!owner || !identity.emailVerified || identity.email?.trim().toLowerCase() !== owner) return 403;
  if (typeof payload !== "object" || payload === null || Object.keys(payload).length !== 1 ||
      !("pilot" in payload) || payload.pilot !== "fictional-recipe") return 400;
  if (!process.env.RECIPE_OWNER_PILOT_CLAUDE_KEY) return 503;
  try {
    const ledger = makeLedger("restaurant-app-test1","recipe-quota",await googleToken(),undefined,"migrationSmoke-owner-generation-v1");
    return await claimQuota(ledger,new Date("2099-12-01T00:00:00Z"),createHash("sha256").update(identity.uid).digest("hex"),1,1) ? null : 429;
  } catch {
    return 503;
  }
}
