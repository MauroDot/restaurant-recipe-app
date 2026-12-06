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
