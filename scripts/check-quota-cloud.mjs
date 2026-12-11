import {randomUUID} from "node:crypto";

const runId = process.env.RR_QUOTA_SMOKE_ID;
if (runId) {
  try {
    if (process.env.RENDER !== "true" || process.env.RENDER_SERVICE_ID !== "srv-dcapm1nlk1mc73b51400" ||
        process.env.CLAUDE_API_KEY || process.env.RECIPE_PAID_ENABLED === "1" ||
        !/^rr-[a-z0-9]{6,32}$/.test(runId)) throw new Error("Smoke test guard refused");
    const {googleToken} = await import("../src/lib/quotaGoogleAuth.ts");
    const {makeLedger} = await import("../src/lib/quotaFirestore.ts");
    const {claimQuota} = await import("../src/lib/quotaCore.ts");
    const token = await googleToken();
    const project = "restaurant-app-test1";
    const origin = "https://firestore.googleapis.com";
    const outside = await fetch(
      `${origin}/v1/projects/${project}/databases/(default)/documents/migrationSmoke/nonexistent-${randomUUID()}`,
      {headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.timeout(5000)}
    );
    const reason = outside.status === 403 ? await outside.json() : null;
    if (reason?.error?.status !== "PERMISSION_DENIED") throw new Error("Isolation was not verified");
    const ledger = makeLedger(project,"recipe-quota",token,origin,`migrationSmoke-${runId}`);
    const time = new Date("2031-01-01T00:00:00Z");
    const before = await ledger.read("2031-01-global");
    if (before.count === 0) {
      const attempts = await Promise.all([
        claimQuota(ledger,time,"fake-a",1,1),claimQuota(ledger,time,"fake-b",1,1),
      ]);
      if (attempts.filter(Boolean).length !== 1) throw new Error("Expected one synthetic reservation");
    } else if (before.count !== 1) throw new Error("Unexpected synthetic state");
    const result = await ledger.read("2031-01-global");
    if (result.count !== 1) throw new Error("Synthetic counter readback failed");
    console.log(`RR_QUOTA_SMOKE_PASS ${runId}: quota write/read verified, default DB denied, no provider calls`);
  } catch {
    // Never print request bodies, credentials, tokens, or upstream details.
    console.error(`RR_QUOTA_SMOKE_NOT_VERIFIED ${/^rr-[a-z0-9]{6,32}$/.test(runId) ? runId : "invalid-run"}`);
    process.exitCode = 1;
  }
}

// A named Render deployment may serve the paid bridge only after a key scope
// and quota read check. This does not invoke an inference request.
if (process.env.RECIPE_PAID_ENABLED === "1" || process.env.RECIPE_PILOT_GATE === "1") {
  let phase = "configuration";
  try {
    const key = process.env.CLAUDE_API_KEY;
    const workspace = process.env.RECIPE_RELEASE_WORKSPACE_ID ?? "";
    const uid = process.env.RECIPE_PAID_ALLOWED_UIDS ?? "";
    if (process.env.RENDER !== "true" || process.env.RENDER_SERVICE_ID !== "srv-dcapm1nlk1mc73b51400" ||
        process.env.RECIPE_PAID_ENABLED !== "1" || process.env.RECIPE_PILOT_GATE !== "1" ||
        process.env.RECIPE_OWNER_INVOICE_PILOT === "1" || process.env.RECIPE_OWNER_GENERATION_PILOT === "1" ||
        process.env.RECIPE_LEDGER_PROJECT !== "restaurant-app-test1" || process.env.RECIPE_LEDGER_DATABASE !== "recipe-quota" ||
        process.env.RECIPE_PAID_TOTAL_MONTH !== "5" || process.env.RECIPE_PAID_PER_USER_MONTH !== "5" ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(uid) || !key || !/^wrkspc_[a-zA-Z0-9]+$/.test(workspace)) throw Error("Configuration refused");
    phase = "provider_model";
    const model = await fetch("https://api.anthropic.com/v1/models/claude-opus-5",{
      headers:{"x-api-key":key,"anthropic-version":"2023-06-01","anthropic-workspace-id":workspace},
      redirect:"error",signal:AbortSignal.timeout(12000),
    });
    if (!model.ok) throw Error("Cannot verify provider key");
    const tester = process.env.RECIPE_TESTER_EMAIL;
    if (tester) {
      phase = "tester_configuration";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tester.trim())) throw Error("Tester email config refused");
      phase = "tester_model";
      const {TESTER_MODEL} = await import("../src/lib/testerGrant.ts");
      const check = await fetch(`https://api.anthropic.com/v1/models/${TESTER_MODEL}`,{
        headers:{"x-api-key":key,"anthropic-version":"2023-06-01","anthropic-workspace-id":workspace},
        redirect:"error",signal:AbortSignal.timeout(12000),
      });
      if (!check.ok) throw Error("Tester model is not available in the capped workspace");
    }
    phase = "named_quota";
    const {googleToken} = await import("../src/lib/quotaGoogleAuth.ts");
    const {makeLedger} = await import("../src/lib/quotaFirestore.ts");
    await makeLedger("restaurant-app-test1","recipe-quota",await googleToken(),undefined,"migrationSmoke-owner-release").read("readiness-probe");
    if (tester) {
      phase = "tester_quota";
      await makeLedger("restaurant-app-test1","recipe-quota",await googleToken(),undefined,"recipeTesterGrant").read("tester-recipes-v1-reserved");
      console.info("RR_TESTER_GRANT_READY: verified model and quota read; no inference");
    }
    console.info("RR_OWNER_RELEASE_READY: workspace credential and quota read verified without inference");
  } catch {
    console.error("RR_OWNER_RELEASE_BLOCKED",phase);
    process.exitCode=1;
  }
}
