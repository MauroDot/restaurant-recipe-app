import test from "node:test";
import assert from "node:assert/strict";
import {testerEligibility,reserveTesterBatch,restoreFailedTesterBatch,TESTER_MAX_ATTEMPTS} from "../src/lib/testerGrant.ts";

function memory() {
  const docs = new Map();
  let seq = 0;
  return {
    async read(key) {return docs.get(key) ?? {count:0};},
    async commit(writes) {
      if (writes.some(w=>w.version!==docs.get(w.key)?.version)) return "conflict";
      for (const w of writes) docs.set(w.key,{count:w.count,version:String(++seq)});
      return "committed";
    }
  };
}
test("only a matching Firebase verified address enters the recipe tester path", () => {
  const verified={uid:"tester-uid",email:"TESTER@example.test",emailVerified:true};
  assert.equal(testerEligibility(verified,"tester@example.test","owner-uid"),"eligible");
  assert.equal(testerEligibility({...verified,emailVerified:false},"tester@example.test","owner-uid"),"verify");
  assert.equal(testerEligibility({...verified,email:"other@example.test"},"tester@example.test","owner-uid"),"outside");
  assert.equal(testerEligibility({...verified,uid:"owner-uid"},"tester@example.test","owner-uid"),"outside");
  assert.equal(testerEligibility(verified,undefined,"owner-uid"),"outside");
});
test("lifetime batches are 3,3,3,3,3,3,2 then unavailable",async()=>{
  const ledger=memory(), sizes=[];
  for(let i=0;i<8;i++) sizes.push(await reserveTesterBatch(ledger));
  assert.deepEqual(sizes,[3,3,3,3,3,3,2,null]);
});
test("concurrent calls cannot both take the last two recipes",async()=>{
  const ledger=memory();
  for(let i=0;i<6;i++) assert.equal(await reserveTesterBatch(ledger),3);
  assert.deepEqual((await Promise.all([reserveTesterBatch(ledger),reserveTesterBatch(ledger)])).sort(),[2,null]);
});
test("known failures return recipe slots without restoring paid attempts",async()=>{
  const ledger=memory();
  for(let i=0;i<TESTER_MAX_ATTEMPTS;i++){
    assert.equal(await reserveTesterBatch(ledger),3);
    await restoreFailedTesterBatch(ledger,3);
  }
  assert.equal(await reserveTesterBatch(ledger),null);
});
test("store errors fail closed",async()=>{
  await assert.rejects(reserveTesterBatch({async read(){throw Error("offline");},async commit(){assert.fail()}}),/offline/);
  await assert.rejects(reserveTesterBatch({async read(){return {count:NaN};},async commit(){assert.fail()}}),/Invalid/);
});
