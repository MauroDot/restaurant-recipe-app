import { INVOICE_BODY_MAX, readPaidBody } from "@/lib/boundedPaidBody";
import { relayPaid } from "@/lib/paidBridgeCore";
import { verifyFirebaseIdToken } from "@/lib/verifyIdToken";

export const maxDuration = 60;

export function POST(req: Request) {
  return relayPaid(req,"/api/invoices/parse",{
    enabled:process.env.RECIPE_LEGACY_BRIDGE_ENABLED === "1",
    verify:verifyFirebaseIdToken,
    readBody:request=>readPaidBody(request,INVOICE_BODY_MAX),
  });
}
