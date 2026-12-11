import { RECIPE_BODY_MAX, paidBodyFailure, readPaidBody } from "@/lib/boundedPaidBody";
import { paidRequestBlock } from "@/lib/paidQuota";
import { recipePilotActive, recipePilotBlock } from "@/lib/ownerPilot";
import Anthropic from "@anthropic-ai/sdk";
import { generateRecipesStream } from "@/lib/claude";
import { GenerateRecipeParamsSchema, RecipesResponseSchema, TesterRecipesResponseSchema } from "@/lib/recipeSchema";
import { verifyFirebaseIdToken, type VerifiedIdToken } from "@/lib/verifyIdToken";

import type { Ledger } from "@/lib/quotaCore";
import { makeLedger } from "@/lib/quotaFirestore";
import { googleToken } from "@/lib/quotaGoogleAuth";
import { reserveTesterBatch, restoreFailedTesterBatch, testerEligibility, TESTER_BATCH_HEADER, TESTER_BATCH_VALUE, TESTER_BODY_BYTES } from "@/lib/testerGrant";

// Node.js runtime is the default in Next.js 16 (the 'edge' runtime is
// deprecated), so no `export const runtime` override is needed here.

function mapClaudeError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError) {
    return "Recipe generation is rate-limited. Please try again shortly.";
  }
  if (err instanceof Anthropic.AuthenticationError) {
    return "Recipe generation is misconfigured.";
  }
  if (err instanceof Anthropic.APIError) {
    return err.message;
  }
  return "Recipe generation failed.";
}

function unauthorized(): Response {
  return new Response(
    JSON.stringify({ type: "error", message: "Unauthorized." }),
    { status: 401, headers: { "Content-Type": "application/json" } }
  );
}

export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization");
  const idToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : null;
  if (!idToken) {
    return unauthorized();
  }
  let identity: VerifiedIdToken;
  try {
    identity = await verifyFirebaseIdToken(idToken);
  } catch {
    return unauthorized();
  }

  let body: unknown;
  try { body = JSON.parse(await readPaidBody(req, RECIPE_BODY_MAX)); }
  catch (err) { return paidBodyFailure(err); }
  const pilot = recipePilotActive();
  const fixture = {
    cuisine:"italian",dishType:"side",style:"rustic",servings:4,targetCost:2,
    availableIngredients:[{name:"Potatoes",unit:"lb"},{name:"Olive Oil",unit:"fl oz"},
      {name:"Rosemary",unit:"oz"},{name:"Garlic",unit:"oz"},{name:"Salt",unit:"oz"}],
  };
  const parsed = GenerateRecipeParamsSchema.safeParse(pilot ? fixture : body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ type: "error", message: "Invalid request." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const pilotKey = pilot ? process.env.RECIPE_OWNER_PILOT_CLAUDE_KEY : undefined;
  let testerCount: 2 | 3 | undefined;
  let testerLedger: Ledger | undefined;
  const isRelease = process.env.RENDER === "true" && process.env.RENDER_SERVICE_ID === "srv-dcapm1nlk1mc73b51400";
  const tester = !pilot && isRelease ? testerEligibility(identity,process.env.RECIPE_TESTER_EMAIL,process.env.RECIPE_PAID_ALLOWED_UIDS) : "outside";
  const rejectTester = (message: string, status: number, code?: string) =>
    Response.json({type:"error",message,code},{status,headers:{"Cache-Control":"no-store"}});
  if (tester !== "outside") {
    if (req.headers.get(TESTER_BATCH_HEADER) !== TESTER_BATCH_VALUE) return rejectTester("For this tester allowance, use the current Recipe App on Render.",409);
    if (tester === "verify") return rejectTester("Verify your email address before using your tester allowance.",403,"tester-email-verification");
    if (Buffer.byteLength(JSON.stringify(parsed.data),"utf8") > TESTER_BODY_BYTES) return rejectTester("This tester request is too large. Use fewer custom ingredients.",413);
    if (process.env.RECIPE_PAID_ENABLED !== "1" || !process.env.CLAUDE_API_KEY ||
        !/^wrkspc_[a-zA-Z0-9]+$/.test(process.env.RECIPE_RELEASE_WORKSPACE_ID ?? "") ||
        process.env.RECIPE_LEDGER_PROJECT !== "restaurant-app-test1" || process.env.RECIPE_LEDGER_DATABASE !== "recipe-quota") {
      return rejectTester("Tester recipes are temporarily unavailable.",503);
    }
    try {
      const ledger = makeLedger("restaurant-app-test1","recipe-quota",await googleToken(),undefined,"recipeTesterGrant");
      const size = await reserveTesterBatch(ledger);
      if (!size) return rejectTester("Your one-time tester allowance is used up or has reached its safety limit.",429);
      testerCount = size;
      testerLedger = ledger;
    } catch {
      return rejectTester("Tester recipes are temporarily unavailable.",503);
    }
  } else if (pilot) {
    const blocked = await recipePilotBlock(identity, body);
    if (blocked || !pilotKey) return Response.json({type:"error"}, {status:blocked ?? 503,headers:{"Cache-Control":"no-store"}});
  } else {
    const quotaBlock = await paidRequestBlock(identity.uid);
    if (quotaBlock) return quotaBlock;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      let testerValidated = false;
      try {
        const claudeStream = generateRecipesStream(parsed.data,pilotKey,testerCount);
        let bufferedJson = "";
        for await (const event of claudeStream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            if (pilot || testerCount) bufferedJson += event.delta.text;
            else send({ type: "text", text: event.delta.text });
          }
        }
        if (pilot || testerCount) {
          const result = (testerCount === 2 ? TesterRecipesResponseSchema : RecipesResponseSchema).parse(JSON.parse(bufferedJson));
          const known = new Map<string, Set<string>>();
          for (const i of parsed.data.availableIngredients) {
            const units = known.get(i.name) ?? new Set<string>();
            units.add(i.unit);
            known.set(i.name,units);
          }
          const names = new Set(result.recipes.map(r=>r.name.trim().toLowerCase()));
          if (names.size !== (testerCount ?? 3) || names.has("") || result.recipes.some(r=>r.ingredients.some(i=>!known.get(i.ingredientName)?.has(i.unit)))) {
            throw Error("Fictional recipe did not match the pilot constraints");
          }
          if (pilot) console.info("RR_OWNER_GENERATION_PASS");
          if (testerCount) testerValidated = true;
          send({type:"text",text:JSON.stringify(result)});
        }
        send({ type: "done" });
      } catch (err) {
        if (testerLedger && testerCount && !testerValidated) {
          try { await restoreFailedTesterBatch(testerLedger,testerCount); }
          catch { console.error("RR_TESTER_RESERVATION_RESTORE_UNVERIFIED"); }
        }
        if (pilot) console.error("RR_OWNER_GENERATION_FAILURE",err instanceof Anthropic.APIError ? err.status : "stream_or_validation");
        send({ type: "error", message: pilot ? "The private recipe test did not pass. No retry was made." : testerCount ? "Tester generation did not complete. No automatic retry was made." : mapClaudeError(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
