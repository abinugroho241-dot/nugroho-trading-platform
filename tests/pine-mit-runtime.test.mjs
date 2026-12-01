import test from "node:test";
import assert from "node:assert/strict";
import {PineScriptRunner} from "@quanttrade/pinescript";
const bars=Array.from({length:80},(_,i)=>{
  const p=100+Math.sin(i/4)*4+i*.08;
  return {time:1735689600+i*60,open:p,high:p+.5,low:p-.5,close:p,volume:100};
});
test("MIT engine validates and executes a basic Pine strategy with actual bars",()=>{
 const source=`//@version=6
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
 const v=PineScriptRunner.validate(source);
 assert.equal(typeof v.valid,"boolean");
 const result=PineScriptRunner.run(source,bars);
 assert.equal(typeof result.success,"boolean");
 assert.ok(Array.isArray(result.errors));
 assert.ok(result.success,JSON.stringify(result.errors));
 assert.ok(Array.isArray(result.plots));
});
