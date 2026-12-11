import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const root = new URL("../",import.meta.url);
const state = { docs:new Map(), calls:[], seq:0, ownerClaims:[], invoiceCalls:0, invalid:false };
globalThis.recipeTesterRouteTest = state;
const mocks = {
  "@/lib/verifyIdToken":`export async function verifyFirebaseIdToken(token) {
    const valid = {
      tester: { uid:"test-uid", email:"tester@example.test", emailVerified:true },
      unverified: { uid:"test-uid", email:"tester@example.test", emailVerified:false },
      owner: { uid:"owner-uid", email:"owner@example.test", emailVerified:false },
      outsider: { uid:"outsider-uid", email:"outsider@example.test", emailVerified:true }
    };
    if (!valid[token]) throw Error("invalid");
    return valid[token];
  }`,
  "@/lib/quotaGoogleAuth":'export async function googleToken(){ return "local-no-network"; }',
  "@/lib/quotaFirestore":`export function makeLedger(_project,_db,_token,_origin,collection) {
    if(collection!=="recipeTesterGrant") throw Error("unsafe collection");
    const s=globalThis.recipeTesterRouteTest;
    return {async read(key){return s.docs.get(key)??{count:0};},async commit(rows){
      if(rows.some(w=>w.version!==s.docs.get(w.key)?.version))return "conflict";
      for(const w of rows)s.docs.set(w.key,{count:w.count,version:String(++s.seq)});
      return "committed";
    }};
  }`,
  "@/lib/paidQuota":`export async function paidRequestBlock(uid) {
    if(uid!=="owner-uid") return Response.json({type:"error"},{status:403});
    globalThis.recipeTesterRouteTest.ownerClaims.push(uid); return null;
  }`,
  "@/lib/ownerPilot":`export const recipePilotActive=()=>false, ownerPilotActive=()=>false;
    export async function recipePilotBlock(){throw Error("pilot not expected");}
    export async function ownerPilotBlock(){throw Error("invoice pilot not expected");}`,
  "@/lib/claude":`export async function* generateRecipesStream(_input,_key,count) {
    const s=globalThis.recipeTesterRouteTest; s.calls.push(count??"owner");
    yield {type:"content_block_delta",delta:{type:"text_delta",text:JSON.stringify({recipes:Array.from({length:count??3},(_,i)=>({
      name:"Dish "+i,description:"Synthetic",instructions:["Cook"],ingredients:[{ingredientName:s.invalid?"invented":"Potatoes",quantity:1,unit:"lb"}]
    }))})}};
  }`,
  "@/lib/invoiceOcr":`export async function parseInvoiceWithClaudeVision(){globalThis.recipeTesterRouteTest.invoiceCalls++; throw Error("Synthetic");}`,
};
registerHooks({
  resolve(specifier,context,next) {
    if (Object.hasOwn(mocks,specifier)) return {url:"mock:"+specifier,shortCircuit:true};
    if(specifier.startsWith("@/lib/")) return {url:new URL("src/lib/"+specifier.slice(6)+".ts",root).href,shortCircuit:true};
    return next(specifier,context);
  },
  load(url,context,next) {
    if(url.startsWith("mock:"))return {format:"module",source:mocks[url.slice(5)],shortCircuit:true};
    if(url.startsWith(root.href)&&url.endsWith(".ts"))return {format:"module",source:stripTypeScriptTypes(readFileSync(new URL(url),"utf8"),{mode:"transform"}),shortCircuit:true};
    return next(url,context);
  },
});
const {POST}=await import("../app/api/recipes/generate/route.ts");
const {POST:invoice}=await import("../app/api/invoices/parse/route.ts");
Object.assign(process.env,{
  RENDER:"true",RENDER_SERVICE_ID:"srv-dcapm1nlk1mc73b51400",RECIPE_TESTER_EMAIL:"tester@example.test",
  RECIPE_PAID_ALLOWED_UIDS:"owner-uid",RECIPE_PAID_ENABLED:"1",CLAUDE_API_KEY:"synthetic",
  RECIPE_RELEASE_WORKSPACE_ID:"wrkspc_synthetic",RECIPE_LEDGER_PROJECT:"restaurant-app-test1",RECIPE_LEDGER_DATABASE:"recipe-quota",
});
const fixture={cuisine:"italian",dishType:"side",style:"rustic",servings:4,targetCost:2,availableIngredients:[{name:"Potatoes",unit:"lb"}]};
function req(token,data=fixture,sized=true) {
  return new Request("http://localhost",{
    method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{}),...(sized?{"x-recipe-batch-schema":"sized-v1"}:{})},body:JSON.stringify(data),
  });
}
async function events(response){return (await response.text()).trim().split("\n").map(x=>JSON.parse(x));}

test("unauthorized, wrong account, legacy client and unverified account consume nothing",async()=>{
  assert.equal((await POST(req(""))).status,401);
  assert.equal((await POST(req("outsider"))).status,403);
  assert.equal((await POST(req("tester",fixture,false))).status,409);
  const v=await POST(req("unverified"));
  assert.equal(v.status,403);
  assert.equal((await v.json()).code,"tester-email-verification");
  assert.equal(state.calls.length,0);
  assert.equal(state.docs.size,0);
});
test("owner still uses the existing quota/model and legacy format",async()=>{
  const response=await POST(req("owner",fixture,false));
  const data=await events(response);
  assert.equal(JSON.parse(data[0].text).recipes.length,3);
  assert.deepEqual(state.ownerClaims,["owner-uid"]);
  assert.deepEqual(state.calls,["owner"]);
  assert.equal(state.docs.size,0);
});
test("oversized tester input is denied before billing",async()=>{
  const data={...fixture,availableIngredients:Array.from({length:300},()=>({name:"x".repeat(110),unit:"lb"}))};
  assert.equal((await POST(req("tester",data))).status,413);
  assert.equal(state.docs.size,0);
});
test("tester cannot call invoice scanning",async()=>{
  const r=await invoice(req("tester",{mimeType:"application/pdf",base64Data:Buffer.from("%PDF-1.4 test\n").toString("base64")}));
  assert.equal(r.status,403);
  assert.equal(state.invoiceCalls,0);
});
test("tester gets exactly 20 validated recipe outputs, with a retry after invalid output",async()=>{
  state.invalid=true;
  const fail=await events(await POST(req("tester")));
  assert.equal(fail[0].type,"error");
  state.invalid=false;
  const batches=[];
  for(let i=0;i<7;i++) {
    const r=await POST(req("tester"));
    assert.equal(r.status,200);
    const batch=await events(r);
    assert.equal(batch.at(-1).type,"done");
    batches.push(JSON.parse(batch[0].text).recipes.length);
  }
  assert.deepEqual(batches,[3,3,3,3,3,3,2]);
  assert.equal((await POST(req("tester"))).status,429);
});
