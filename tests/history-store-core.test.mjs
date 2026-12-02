import test from "node:test";
import assert from "node:assert/strict";
import {historyKey,splitHistoryDays,mergeHistoryDay,summarizeDays,LIVE_WINDOW,ANNUAL_CAPACITY} from "../lib/market/history-store-core.ts";
const base=Date.UTC(2024,0,1);
const mk=i=>({date:new Date(base+i*60000).toISOString(),open:100,high:101,low:99,close:100,volume:null});
test("600,000 fixture candles fit daily storage and count exactly",()=>{
 const n=ANNUAL_CAPACITY,groups=splitHistoryDays(Array.from({length:n},(_,i)=>mk(i)));
 const summary=summarizeDays([...groups].map(([day,b])=>({day,count:b.length,first:b[0].date,last:b.at(-1).date})));
 assert.equal(summary.count,n);assert.equal(summary.first,mk(0).date);assert.equal(summary.last,mk(n-1).date);
 assert.ok(groups.size>=416);assert.equal(LIVE_WINDOW,10000);
});
test("providers, exchanges, instruments, timeframes and imported datasets stay separate",()=>{
 const base={provider:"biquote",asset:"commodity",symbol:"XAU/USD",interval:"1min"};
 const distinct=[base,{...base,provider:"other"},{...base,symbol:"EUR/USD"},{...base,exchange:"XNYS"},{...base,interval:"5min"},{...base,provider:"user-import",archiveId:"a"},{...base,provider:"user-import",archiveId:"b"}];
 assert.equal(new Set(distinct.map(s=>historyKey(s))).size,distinct.length);
});
test("provider updates revise same candle without dropping old data; immutable conflicts reject",()=>{
 const a=mk(0),b=mk(1),c=mk(2),updated={...b,close:100.5};
 assert.deepEqual(mergeHistoryDay([a,b],[updated,c]),[a,updated,c]);
 assert.throws(()=>mergeHistoryDay([a,b],[updated],true),/CONFLICT/);
 assert.throws(()=>splitHistoryDays([b,a]),/ORDERED/);
});
