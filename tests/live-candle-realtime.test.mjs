import test from "node:test";
import assert from "node:assert/strict";
import {liveBar} from "../lib/market/live.ts";
const stamp="2026-12-01T10:30:00.000Z";
const closed={date:stamp,open:3640,high:3650,low:3635,close:3647,volume:null};
const tick=(time,price)=>({symbol:"XAUUSD",mid:price,timestamp:time});
test("live tick updates currently forming minute even if it is last downloaded candle",()=>{
 const r=liveBar(undefined,tick("2026-12-01T10:30:01.000Z",3649),"XAU/USD","1min",closed);
 assert.ok(r);assert.equal(r.candle.date,stamp);
 assert.equal(r.candle.open,3640);
 assert.equal(r.candle.high,3650);
 assert.equal(r.candle.low,3635);
 assert.equal(r.candle.close,3649);
});
test("multiple same-second prices preserve OHLC and latest trade price",()=>{
 const r1=liveBar(undefined,tick("2026-12-01T10:30:02.000Z",3652),"XAU/USD","1min",closed);
 const r2=liveBar(r1.candle,tick("2026-12-01T10:30:02.000Z",3645),"XAU/USD","1min",closed);
 assert.equal(r2.candle.high,3652);
 assert.equal(r2.candle.close,3645);
 assert.equal(r2.candle.low,3635);
});
test("tick for older candle must still be rejected",()=>{
 const r=liveBar(undefined,tick("2026-12-01T10:29:59.000Z",3640),"XAU/USD","1min",closed);
 assert.equal(r,null);
});
test("new minute opens independent OHLC candle",()=>{
 const r=liveBar(closed,tick("2026-12-01T10:31:02.000Z",3650),"XAU/USD","1min",closed);
 assert.ok(r);assert.equal(r.candle.open,3650);
 assert.equal(r.candle.date,"2026-12-01T10:31:00.000Z");
});
