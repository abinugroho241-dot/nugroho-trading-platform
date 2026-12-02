import test from "node:test";
import assert from "node:assert/strict";
import {cloudStep,deliverPending,formatEmail,nextPending} from "../lib/alerts/cloud-core.mjs";
const now=Math.floor(Date.now()/60000)*60000+1000,minute=Math.floor(now/60000);
function series(n,provider="hfm-mt5"){return {provider,symbol:"XAU/USD",interval:"1min",candles:Array.from({length:n},(_,i)=>({date:new Date((minute-n+i)*60000).toISOString(),open:3600,high:3601,low:3599,close:3600,volume:null}))}}
test("cloud provider isolated, 9000 bars warm-up, no historical notifications",()=>{
 const a=cloudStep(null,series(9060),now,"hfm-mt5");assert.equal(a.view.status,"ARMED_FLAT");assert.equal(a.view.bars,9060);assert.equal(a.outbox.length,0);
 assert.throws(()=>cloudStep(a,series(9060,"biquote"),now,"biquote"),/FEED_MISMATCH/);
 const b=cloudStep(a,series(9060),now,"hfm-mt5");assert.equal(b.view.status,"MONITORING_SIMULATION");assert.equal(b.outbox.length,0);
});
const event={kind:"BUY",id:"BUY:"+minute+":"+minute,minute,entry:3600,sl:3595,tp:3607.5,side:1,fresh:true,delivery:"PENDING",attempts:0};
test("email outbox acceptance persists and retries never duplicate accepted event",async()=>{
 const state={provider:"hfm-mt5",view:{status:"MONITORING_SIMULATION"},outbox:[{...event}]};let calls=0;const writes=[];
 const send=async m=>{calls++;assert.ok(m.key.includes(event.id));assert.ok(m.text.includes("TP: 3607.500"));return {id:"mock-receipt"}};
 await deliverPending(state,now,send,async s=>writes.push(JSON.stringify(s)));
 assert.equal(calls,1);assert.equal(state.outbox[0].delivery,"ACCEPTED");
 await deliverPending(JSON.parse(writes.at(-1)),now,send,async()=>{});assert.equal(calls,1);
});
test("failed or stale email cannot masquerade as accepted",async()=>{
 const state={provider:"hfm-mt5",view:{status:"MONITORING_SIMULATION"},outbox:[{...event}]};
 await deliverPending(state,now,async()=>{throw Error("NETWORK")},async()=>{});
 assert.equal(state.outbox[0].delivery,"PENDING");assert.equal(state.outbox[0].attempts,1);
 assert.equal(nextPending(state,now+180000)[0].delivery,"EXPIRED");
 assert.throws(()=>formatEmail({...event,fresh:false},"hfm-mt5"),/INVALID_NOTICE/);
});
test("gap blocked monitor never dispatches pending notifications",async()=>{
 const state={provider:"hfm-mt5",view:{status:"GAP_BLOCKED"},outbox:[{...event}]};
 let calls=0;await deliverPending(state,now,async()=>{calls++;return {id:"x"}},async()=>{});assert.equal(calls,0);
});
