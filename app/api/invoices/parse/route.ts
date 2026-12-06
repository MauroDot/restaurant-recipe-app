import { INVOICE_BODY_MAX, paidBodyFailure, readPaidBody } from "@/lib/boundedPaidBody";
import { ownerPilotActive, ownerPilotBlock } from "@/lib/ownerPilot";
import { paidRequestBlock } from "@/lib/paidQuota";
import Anthropic from "@anthropic-ai/sdk";
import { parseInvoiceWithClaudeVision } from "@/lib/invoiceOcr";
import {
  InvoiceParseResultSchema,
  ParseInvoiceRequestSchema,
  invoicePayloadIssue,
} from "@/lib/invoiceSchema";
import { verifyFirebaseIdToken, type VerifiedIdToken } from "@/lib/verifyIdToken";

// Cheap insurance against Vercel's default serverless timeout — no NDJSON
// streaming pipeline needed here since a single invoice's response is small
// and bounded, unlike the multi-recipe generation route.
export const maxDuration = 60;

function mapClaudeError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError) {
    return "Invoice parsing is rate-limited. Please try again shortly.";
  }
  if (err instanceof Anthropic.AuthenticationError) {
    return "Invoice parsing is misconfigured.";
  }
  if (err instanceof Anthropic.APIError) {
    return err.message;
  }
  return "Invoice parsing failed.";
}

function unauthorized(): Response {
  return new Response(
    JSON.stringify({ type: "error", message: "Unauthorized." }),
    { status: 401, headers: { "Content-Type": "application/json" } }
  );
}

function badRequest(message: string): Response {
  return new Response(JSON.stringify({ type: "error", message }), {
    status: 400,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization");
  const idToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : null;
  if (!idToken) return unauthorized();
  let identity: VerifiedIdToken;
  try {
    identity = await verifyFirebaseIdToken(idToken);
  } catch {
    return unauthorized();
  }

  let body: unknown;
  try { body = JSON.parse(await readPaidBody(req, INVOICE_BODY_MAX)); }
  catch (err) { return paidBodyFailure(err); }
  const parsed = ParseInvoiceRequestSchema.safeParse(body);
  if (!parsed.success) return badRequest("Invalid request.");

  const payloadIssue = invoicePayloadIssue(parsed.data.base64Data);
  if (payloadIssue === "too-large") return badRequest("File too large. Maximum size is 3 MiB.");
  if (payloadIssue === "invalid") return badRequest("Invalid invoice encoding.");

  const pilot = ownerPilotActive();
  const quotaBlock = pilot ? await ownerPilotBlock(identity,parsed.data.mimeType,parsed.data.base64Data) : await paidRequestBlock(identity.uid);
  if (quotaBlock) return quotaBlock;

  try {
    const pilotKey = pilot ? process.env.RECIPE_OWNER_PILOT_CLAUDE_KEY : undefined;
    if (pilot && !pilotKey) return new Response(null,{status:503});
    const rawText = await parseInvoiceWithClaudeVision(parsed.data,pilotKey);
    const validated = InvoiceParseResultSchema.parse(JSON.parse(rawText));
    if (pilot) {
      const rows = validated.lineItems;
      const match = (quantity: number, unit: string, price: number, cost: number) => rows.some(row =>
        row.itemName.toLowerCase().trim() === "potatoes" && row.quantity === quantity &&
        row.unit.trim().toLowerCase() === unit && row.unitPrice === price && row.lineCost === cost);
      const passed = validated.invoiceDate === "2026-12-05" && validated.total === 12 &&
        rows.length === 2 && match(2,"lb",4,8) && match(16,"oz",0.25,4);
      console.info(passed ? "RR_OWNER_INVOICE_PASS" : "RR_OWNER_INVOICE_MISMATCH");
      return Response.json({passed},{status:passed ? 200 : 502,headers:{"Cache-Control":"no-store"}});
    }
    return new Response(JSON.stringify({ type: "result", data: validated }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    if (pilot) {
      console.error("RR_OWNER_INVOICE_PROVIDER_FAILURE",err instanceof Anthropic.APIError ? err.status : "parse");
      return Response.json({passed:false},{status:502,headers:{"Cache-Control":"no-store"}});
    }
    console.error("Invoice parse failed:", err);
    const message =
      err instanceof Anthropic.APIError
        ? mapClaudeError(err)
        : "Invoice parsing returned unexpected data.";
    return new Response(JSON.stringify({ type: "error", message }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
}
