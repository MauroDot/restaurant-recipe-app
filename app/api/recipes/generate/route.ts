import { RECIPE_BODY_MAX, paidBodyFailure, readPaidBody } from "@/lib/boundedPaidBody";
import { paidRequestBlock } from "@/lib/paidQuota";
import { recipePilotActive, recipePilotBlock } from "@/lib/ownerPilot";
import Anthropic from "@anthropic-ai/sdk";
import { generateRecipesStream } from "@/lib/claude";
import { GenerateRecipeParamsSchema, RecipesResponseSchema } from "@/lib/recipeSchema";
import { verifyFirebaseIdToken, type VerifiedIdToken } from "@/lib/verifyIdToken";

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
  if (pilot) {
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
      try {
        const claudeStream = generateRecipesStream(parsed.data,pilotKey);
        let pilotJson = "";
        for await (const event of claudeStream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            if (pilot) pilotJson += event.delta.text;
            else send({ type: "text", text: event.delta.text });
          }
        }
        if (pilot) {
          const result = RecipesResponseSchema.parse(JSON.parse(pilotJson));
          const known = new Map(fixture.availableIngredients.map(x=>[x.name,x.unit]));
          const names = new Set(result.recipes.map(r=>r.name.trim().toLowerCase()));
          if (names.size !== 3 || names.has("") || result.recipes.some(r=>r.ingredients.some(i=>known.get(i.ingredientName) !== i.unit))) {
            throw Error("Fictional recipe did not match the pilot constraints");
          }
          console.info("RR_OWNER_GENERATION_PASS");
          send({type:"text",text:pilotJson});
        }
        send({ type: "done" });
      } catch (err) {
        if (pilot) console.error("RR_OWNER_GENERATION_FAILURE",err instanceof Anthropic.APIError ? err.status : "stream_or_validation");
        send({ type: "error", message: pilot ? "The private recipe test did not pass. No retry was made." : mapClaudeError(err) });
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
