import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {claimQuota} from "../src/lib/quotaCore.ts";
import {makeLedger} from "../src/lib/quotaFirestore.ts";

const host = process.env.FIRESTORE_EMULATOR_HOST;
const project = "demo-rr-quota";
if (!/^127\.0\.0\.1:\d+$/.test(host ?? "")) throw new Error("Local Firestore emulator required");
const req = createRequire(new URL("../functions/package.json",import.meta.url));
const {initializeApp,deleteApp} = req("firebase-admin/app");
const {getFirestore} = req("firebase-admin/firestore");
const {claimRecipeRevision,checkPaidEnrollment} = req("./lib/paidQuota.js");
const app = initializeApp({projectId:project});
const fixtureUid = "fictional-owner";
const digest = createHash("sha256").update(fixtureUid).digest("hex");
const endpoint = `http://${host}`;
const db = getFirestore("recipe-quota");
const web = makeLedger(project,"recipe-quota","owner",endpoint);
const key = (month,user) => `${month}-${user ? `user-${digest}` : "global"}`;
const date = month => new Date(`${month}-15T12:00:00.000Z`);

test("both hosts claim the same account balance and the default database stays unchanged",async()=>{
  const sentinel = getFirestore().doc(`recipePaidQuota/${key("2030-01",false)}`);
  await sentinel.set({count:900});
  assert.equal(await claimQuota(web,date("2030-01"),digest,1,3),true);
  await assert.rejects(claimRecipeRevision(fixtureUid,{perAccount:1,total:3},date("2030-01")),/monthly request limit/);
  assert.equal((await sentinel.get()).get("count"),900);
  assert.equal((await db.doc(`recipePaidQuota/${key("2030-01",false)}`).get()).get("count"),1);
});
test("concurrent REST and callable paths can't both take the final slot",async()=>{
  const results = await Promise.allSettled([
    claimQuota(web,date("2030-02"),digest,1,1),
    claimRecipeRevision(fixtureUid,{perAccount:1,total:1},date("2030-02")).then(()=>true),
  ]);
  assert.equal(results.filter(x=>x.status==="fulfilled" && x.value===true).length,1);
  assert.equal((await web.read(key("2030-02",false))).count,1);
  assert.equal((await web.read(key("2030-02",true))).count,1);
});
test("client calls cannot read the private quota database",async()=>{
  const res = await fetch(`${endpoint}/v1/projects/${project}/databases/recipe-quota/documents/recipePaidQuota/${key("2030-02",false)}`);
  assert.equal(res.status,403);
});
test("callable denies paid usage if launch flags or enrollment are absent",()=>{
  assert.throws(()=>checkPaidEnrollment(fixtureUid),/not available/);
});
test.after(async()=>deleteApp(app));
