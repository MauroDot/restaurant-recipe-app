import { INVOICE_BODY_MAX, paidBodyFailure, readPaidBody } from "@/lib/boundedPaidBody";
import { paidRequestBlock } from "@/lib/paidQuota";
import Anthropic from "@anthropic-ai/sdk";
import { parseInvoiceWithClaudeVision } from "@/lib/invoiceOcr";
import {
  InvoiceParseResultSchema,
  ParseInvoiceRequestSchema,
  invoicePayloadIssue,
} from "@/lib/invoiceSchema";
import { verifyFirebaseIdToken } from "@/lib/verifyIdToken";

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
  let uid: string;
  try {
    ({uid} = await verifyFirebaseIdToken(idToken));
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

  const quotaBlock = await paidRequestBlock(uid);
  if (quotaBlock) return quotaBlock;

  try {
    const rawText = await parseInvoiceWithClaudeVision(parsed.data);
    const validated = InvoiceParseResultSchema.parse(JSON.parse(rawText));
    return new Response(JSON.stringify({ type: "result", data: validated }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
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
