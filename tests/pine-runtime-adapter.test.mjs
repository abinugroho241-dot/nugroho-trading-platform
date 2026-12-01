import test from "node:test";
import assert from "node:assert/strict";
import {runPineRuntime} from "../lib/indicators/pine-runtime-adapter.ts";
const candles=Array.from({length:90},(_,i)=>{
 const p=100+Math.sin(i/4)*4+i*.09;
 return {date:new Date(Date.UTC(2025,0,1,0,i)).toISOString(),open:p,high:p+.5,low:p-.5,close:p,volume:100};
});
const script=`//@version=6
strategy("EMA Cross Demo",overlay=true,initial_capital=10000)
fastLen = input.int(5, "Fast")
slowLen = input.int(10, "Slow")
fastMA = ta.ema(close,fastLen)
slowMA = ta.ema(close,slowLen)
plot(fastMA,title="Fast EMA")
plot(slowMA,title="Slow EMA")
if ta.crossover(fastMA,slowMA)
    strategy.entry("Long",strategy.long)
if ta.crossunder(fastMA,slowMA)
    strategy.close("Long")`;
test("real strategy executes via MIT Pine runtime adapter on 90 historical candles",()=>{
 const result=runPineRuntime(script,candles,{fastLen:5,slowLen:10});
 assert.equal(result.observations,90);
 assert.equal(typeof result.name,"string");
 assert.ok(Array.isArray(result.plots));
 assert.ok(result.plots.every(p=>p.values.length===90));
});
test("cannot silently run arbitrary years in 5000-bar experimental worker",()=>{
 assert.throws(()=>runPineRuntime(script,candles.slice(0,2),{}),/PINE_BAR_LIMIT/);
});
