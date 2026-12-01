import test from "node:test";
import assert from "node:assert/strict";
import {normalizeDukascopy} from "../lib/market/dukascopy-normalize.ts";
const from="2025-01-02T00:00:00Z",to="2025-01-03T00:00:00Z";
const candle=(timestamp,high=2641)=>({timestamp,open:2640,high,low:2639,close:2640.5});
test("normalize real provider OHLC with deduplication and UTC timestamps",()=>{
 const t=Date.parse(from);
 const bars=normalizeDukascopy([candle(t+60000),candle(t),candle(t+60000)],from,to);
 assert.equal(bars.length,2);
 assert.equal(bars[0].date,"2025-01-02T00:00:00.000Z");
 assert.equal(bars[1].volume,null);
});
test("reject contradictory candles on the same minute",()=>{
 const t=Date.parse(from);
 assert.throws(()=>normalizeDukascopy([candle(t),candle(t,2642)],from,to),/CONFLICTING_PROVIDER_CANDLES/);
});
test("ignore out-of-range records but reject invalid OHLC",()=>{
 const t=Date.parse(from);
 assert.equal(normalizeDukascopy([candle(t-60000)],from,to).length,0);
 assert.throws(()=>normalizeDukascopy([{timestamp:t,open:10,high:9,low:8,close:10}],from,to),/INVALID_CANDLE/);
});
