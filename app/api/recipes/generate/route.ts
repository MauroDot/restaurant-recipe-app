import { RECIPE_BODY_MAX, readPaidBody } from "@/lib/boundedPaidBody";
import { relayPaid } from "@/lib/paidBridgeCore";
import { verifyFirebaseIdToken } from "@/lib/verifyIdToken";

export const maxDuration = 120;

export function POST(req: Request) {
  return relayPaid(req,"/api/recipes/generate",{
    enabled:process.env.RECIPE_LEGACY_BRIDGE_ENABLED === "1",
    verify:verifyFirebaseIdToken,
    readBody:request=>readPaidBody(request,RECIPE_BODY_MAX),
  });
}
