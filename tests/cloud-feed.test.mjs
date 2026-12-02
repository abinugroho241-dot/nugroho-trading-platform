import test from "node:test";
import assert from "node:assert/strict";
import {oandaFeed,biquoteFeed} from "../lib/market/cloud-feed.mjs";
const now=Date.UTC(2026,11,2,12,0,30),end=Math.floor(now/60000)*60000;
const make=(t,complete=true)=>({time:new Date(t).toISOString(),complete,mid:{o:"3600",h:"3601",l:"3599",c:"3600.5"}});
test("practice bootstraps 12000 confirmed M1 candles in 3 GET requests",async()=>{
 const calls=[];const request=async(url,opt)=>{const u=new URL(url);calls.push(u);assert.equal(u.hostname,"api-fxpractice.oanda.com");assert.equal(opt.method,"GET");assert.equal(opt.headers.Authorization,"Bearer test-only");assert.ok(u.pathname.endsWith("/XAU_USD/candles"));
 const t=u.searchParams.has("to")?Date.parse(u.searchParams.get("to")):end;
 const candles=Array.from({length:5000},(_,i)=>make(t-(5000-i)*60000));if(calls.length===1)candles.push(make(end,false));
 return Response.json({instrument:"XAU_USD",granularity:"M1",candles})};
 const r=await oandaFeed({account:"101-001-1234567-001",token:"test-only",bootstrap:true,now,request});
 assert.equal(r.candles.length,12000);assert.equal(calls.length,3);assert.equal(r.candles.at(-1).date,new Date(end-60000).toISOString());assert.equal(r.provider,"oanda-practice-mid");
});
test("missing credentials, wrong symbol, 401 and insufficient bootstrap fail closed",async()=>{
 await assert.rejects(oandaFeed({}),/CREDENTIALS/);
 const a={account:"101-001-1234567-001",token:"test-only",bootstrap:true,now};
 await assert.rejects(oandaFeed({...a,request:async()=>new Response(null,{status:401})}),/HTTP_401/);
 await assert.rejects(oandaFeed({...a,request:async()=>Response.json({instrument:"EUR_USD",granularity:"M1",candles:[]})}),/WRONG_INSTRUMENT/);
 let calls=0;await assert.rejects(oandaFeed({...a,request:async()=>Response.json({instrument:"XAU_USD",granularity:"M1",candles:calls++===0?[make(end-60000)]:[]})}),/INSUFFICIENT_1/);
});
test("biquote excludes open candle and retains source tag",async()=>{
 const r=await biquoteFeed({now,request:async()=>Response.json({symbol:"XAUUSD",interval:"1m",bars:[{openTime:new Date(end-60000).toISOString(),open:3600,high:3601,low:3599,close:3600},{openTime:new Date(end).toISOString(),isOpen:true}]})});
 assert.equal(r.candles.length,1);assert.equal(r.provider,"biquote");
});
