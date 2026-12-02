import test from "node:test";
import assert from "node:assert/strict";
import {advance,emptyState,rowsFromSeries,MIN_BARS} from "../public/nhc-ese/live-engine.mjs";
import {MODEL,createEngine} from "../public/nhc-ese/engine.mjs";
const first=Math.floor(Date.parse("2026-10-05T00:00:00Z")/60000);
let rng=123456789,p=3600;
const random=()=>{rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296};
const rows=Array.from({length:MIN_BARS+18000},(_,i)=>{const o=p;p=Math.max(100,p+(random()-.5)*5+Math.sin(i/90)*.12);return [first+i,o,Math.max(p,o)+random(),Math.min(o,p)-random(),p]});
const at=i=>(rows[i][0]+1)*60000+1000;
const warm=()=>advance(emptyState(),rows.slice(0,MIN_BARS),at(MIN_BARS-1));
test("ESE live rejects other feeds, open bars and malformed data",()=>{
 const now=at(299);const c={date:new Date(rows[299][0]*60000).toISOString(),open:1,high:2,low:1,close:2};
 assert.throws(()=>rowsFromSeries({provider:"other",symbol:"XAU/USD",interval:"1min",candles:[c]},now),/WRONG_FEED/);
 assert.throws(()=>rowsFromSeries({provider:"biquote",symbol:"XAU/USD",interval:"1min",candles:[c],currentCandle:c},now),/UNCONFIRMED/);
 assert.throws(()=>advance(emptyState(),[[first,2,1,1,2]],now),/INVALID/);
});
test("ESE live 300 bars cannot arm or emit any historical signal",()=>{
 const r=advance(emptyState(),rows.slice(0,300),at(299));
 assert.equal(r.view.status,"WARMING_UP");assert.equal(r.view.events.length,0);assert.equal(r.state.start,null);
});
test("ESE warmup arms flat only once and after sufficient same-feed candles",()=>{
 const r=warm();assert.equal(r.view.status,"ARMED_FLAT");assert.equal(r.view.events.length,0);
 assert.equal(r.state.start,rows[MIN_BARS-1][0]+2);
 const again=advance(r.state,rows.slice(MIN_BARS-300,MIN_BARS),at(MIN_BARS-1));
 assert.equal(again.state.start,r.state.start);assert.equal(again.view.events.length,0);assert.equal(again.view.position,null);
});
test("ESE live chronological replay matches frozen engine and persists deduplicated events",()=>{
 const w=warm(),end=rows.length-1,now=at(end);
 const a=advance(w.state,rows.slice(MIN_BARS),now);
 const reference=createEngine(MODEL,{start:w.state.start,end:rows[end][0]+1,lot:.01,capital:1000,currency:"USD",rate:1,spread:.32});
 for(const row of rows)reference.step(...row);
 const ref=reference.result();assert.ok(ref.trades.length>0,"fixture must contain actual ESE trades");
 assert.equal(a.view.events.filter(e=>e.kind==="TP"||e.kind==="SL").length,ref.trades.length);
 assert.equal(a.view.events.filter(e=>e.kind==="BUY"||e.kind==="SELL").length,ref.trades.length+Number(Boolean(ref.open)));
 for(const t of ref.trades){const e=a.view.events.find(x=>x.entryTime===t.entryTime&&(x.kind==="BUY"||x.kind==="SELL"));assert.equal(e.entry,t.entry);assert.equal(e.sl,t.sl);assert.equal(e.tp,t.tp)}
 const b=advance(JSON.parse(JSON.stringify(a.state)),rows.slice(-300),now);
 assert.equal(b.view.newEvents.length,0);assert.deepEqual(b.state.events,a.state.events);
 assert.ok(a.view.events.some(e=>!e.fresh),"old replay must not be called live");
});
test("ESE monitor blocks gaps and revisions instead of fabricating signals",()=>{
 const w=warm(),r=advance(w.state,rows.slice(MIN_BARS+1,MIN_BARS+3),at(MIN_BARS+2));
 assert.equal(r.view.status,"GAP_BLOCKED");assert.equal(r.view.newEvents.length,0);
 const fixed=advance(r.state,[rows[MIN_BARS]],at(MIN_BARS+2));assert.equal(fixed.view.status,"MONITORING_SIMULATION");
 const revised=[...rows[MIN_BARS]];revised[2]+=1;
 const blocked=advance(fixed.state,[revised],at(MIN_BARS+2));
 assert.equal(blocked.view.status,"CONFIRMED_REVISION");assert.equal(blocked.view.newEvents.length,0);
});
test("stale candles never emit fresh events",()=>{
 const w=warm();const r=advance(w.state,rows.slice(MIN_BARS,MIN_BARS+300),at(MIN_BARS+299)+300000);
 assert.equal(r.view.status,"STALE_FEED");assert.equal(r.view.newEvents.length,0);
});
