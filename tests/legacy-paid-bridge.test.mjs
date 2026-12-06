import test from "node:test";
import assert from "node:assert/strict";
import {relayPaid} from "../src/lib/paidBridgeCore.ts";
import {readPaidBody} from "../src/lib/boundedPaidBody.ts";
const make = (headers={},body="{}")=>new Request("https://legacy.test/api/invoices/parse",{
  method:"POST",headers:{"Content-Type":"application/json",...headers},body,
});
const path="/api/invoices/parse";
const closed = ()=>{ throw new Error("unexpected call"); };
const opts={enabled:true,verify:async()=>{},readBody:r=>readPaidBody(r,40),send:async()=>closed()};
test("disabled bridge, missing token and rejected token never forward",async()=>{
  assert.equal((await relayPaid(make(),path,{...opts,enabled:false,verify:closed})).status,503);
  assert.equal((await relayPaid(make(),path,{...opts,verify:closed})).status,401);
  assert.equal((await relayPaid(make({Authorization:"Bearer bad"}),path,{...opts,verify:async()=>closed()})).status,401);
});
test("verified Firebase token goes only to configured Render endpoint and 429 remains 429",async()=>{
  const r=await relayPaid(make({Authorization:"Bearer fixture","x-destination":"https://elsewhere.test"}),path,{
    ...opts,verify:async token=>assert.equal(token,"fixture"),send:async(url,options)=>{
      assert.equal(url,"https://mauro-recipe-app.onrender.com/api/invoices/parse");
      assert.equal(options.method,"POST"); assert.equal(options.redirect,"error");
      assert.equal(options.headers.Authorization,"Bearer fixture");assert.equal(options.body,"{}");
      assert.equal(Object.keys(options.headers).length,3);
      return Response.json({type:"error",message:"Limit reached"},{status:429,headers:{"Retry-After":"42","Set-Cookie":"not-forwarded=1"}});
    },
  });
  assert.equal(r.status,429); assert.equal(r.headers.get("retry-after"),"42");
  assert.equal(r.headers.get("set-cookie"),null); assert.equal((await r.json()).message,"Limit reached");
});
test("recipe NDJSON stays streamed and uses the recipe route",async()=>{
  const source = new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{"type":"done"}\n'));c.close()}});
  const r=await relayPaid(make({Authorization:"Bearer fixture"}),"/api/recipes/generate",{
    ...opts,send:async url=>{
      assert.match(url,/\/api\/recipes\/generate$/);
      return new Response(source,{headers:{"content-type":"application/x-ndjson; charset=utf-8"}});
    },
  });
  assert.equal(r.status,200);assert.match(r.headers.get("content-type"),/ndjson/);assert.equal(await r.text(),'{"type":"done"}\n');
});
test("rejects oversized streams without trusting Content-Length",async()=>{
  let calls=0;
  const send=async()=>{calls++;return Response.json({});};
  const optsWithSend={...opts,send};
  const headers={Authorization:"Bearer fixture"};
  assert.equal((await relayPaid(make(headers,"x".repeat(41)),path,optsWithSend)).status,413);
  assert.equal((await relayPaid(make({...headers,"Content-Length":"41"}),path,optsWithSend)).status,413);
  assert.equal((await relayPaid(make({...headers,"Content-Type":"text/plain"}),path,optsWithSend)).status,415);
  assert.equal(calls,0);
});
test("network or non-JSON failures make only one upstream attempt",async()=>{
  let calls=0;
  for(const reply of [()=>{throw new Error("down")},()=>new Response("maintenance",{status:503})]){
    calls=0;
    const result=await relayPaid(make({Authorization:"Bearer fixture"}),path,{...opts,send:async()=>{calls++;return reply()}});
    assert.equal(result.status,503);assert.equal(calls,1);assert.equal((await result.json()).type,"error");
  }
});
