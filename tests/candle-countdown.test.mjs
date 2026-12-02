import test from "node:test";
import assert from "node:assert/strict";
import {candleCountdown} from "../lib/chart/candle-countdown.ts";
const date="2026-12-01T10:30:00.000Z";
test("live M1 candle clock counts down and stays in current bar",()=>{
 const now=Date.parse("2026-12-01T10:30:18.000Z");
 assert.deepEqual(candleCountdown(date,"1min",now,"2026-12-01T10:30:17.000Z",true),
   {status:"ACTIVE",text:"00:42",seconds:42});
 assert.equal(candleCountdown(date,"1min",Date.parse("2026-12-01T10:31:01Z"),"2026-12-01T10:30:59Z",true).status,"EXPIRED");
});
test("historical and stale feeds do not show misleading countdown",()=>{
 const now=Date.parse("2026-12-01T10:30:18.000Z");
 assert.equal(candleCountdown(date,"1min",now,"2026-12-01T10:30:17.000Z",false).status,"UNAVAILABLE");
 assert.equal(candleCountdown(date,"1min",now,"2026-12-01T10:29:10.000Z",true).status,"STALE");
 assert.equal(candleCountdown(date,"1w",now,"2026-12-01T10:30:17.000Z",true).status,"UNAVAILABLE");
});
test("higher timeframe uses correct period",()=>{
 const now=Date.parse("2026-12-01T10:30:18Z");
 assert.equal(candleCountdown(date,"5min",now,"2026-12-01T10:30:17Z",true).text,"04:42");
});
