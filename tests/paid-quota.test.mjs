import test from "node:test";
import assert from "node:assert/strict";
import {claimQuota} from "../src/lib/quotaCore.ts";
const now = new Date("2026-12-06T00:00:00Z");
function memory() {
  const docs = new Map();
  return {
    docs,
    async read(key){return docs.get(key) ?? {count:0};},
    async commit(writes) {
      if(writes.some(w=>w.version!==docs.get(w.key)?.version)) return "conflict";
      for(const w of writes)docs.set(w.key,{count:w.count,version:String(w.count)});
      return "committed";
    }
  };
}
test("per-account and total caps consume the same monthly budget",async()=>{
  const x=memory();
  assert.equal(await claimQuota(x,now,"A",1,2),true);
  assert.equal(await claimQuota(x,now,"A",1,2),false);
  assert.equal(await claimQuota(x,now,"B",1,2),true);
  assert.equal(await claimQuota(x,now,"C",1,2),false);
  assert.equal(x.docs.get("2026-12-global").count,2);
  assert.equal(await claimQuota(x,new Date("2027-01-01"),"A",1,2),true);
});
test("parallel instances cannot both claim the last allowance",async()=>{
  const x=memory();
  assert.deepEqual((await Promise.all([
    claimQuota(x,now,"A",1,1),claimQuota(x,now,"B",1,1)
  ])).sort(),[false,true]);
  assert.equal(x.docs.get("2026-12-global").count,1);
});
test("store failure, malformed state, and exhausted conflicts fail closed",async()=>{
  const broken={async read(){throw new Error("offline")},async commit(){assert.fail()}};
  await assert.rejects(claimQuota(broken,now,"A",2,5),/offline/);
  await assert.rejects(claimQuota({async read(){return {count:NaN}},async commit(){assert.fail()}},now,"A",2,5),/Invalid/);
  await assert.rejects(claimQuota({async read(){return {count:0}},async commit(){return "conflict"}},now,"A",2,5),/safely/);
});
