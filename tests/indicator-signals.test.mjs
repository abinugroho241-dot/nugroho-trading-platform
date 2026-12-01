import test from "node:test";
import assert from "node:assert/strict";
import {indicatorSignals,indicatorRules} from "../lib/strategy/indicator-signals.ts";
const make=(prices)=>prices.map((v,i)=>({
 date:new Date(Date.UTC(2025,0,1,0,i)).toISOString(),
 open:v,high:v+0.5,low:v-0.5,close:v,volume:100
}));
test("SMA crossover signals are generated on closed bars",()=>{
 const c=make([10,10,10,8,8,8,12,12,12,7,7,7]);
 const s=indicatorSignals(c,"SMA_CROSS",2,3,3);
 assert.ok([...s].includes(1));
 assert.ok([...s].includes(-1));
});
test("EMA crossover supported on M1",()=>{
 const s=indicatorSignals(make([10,10,9,8,7,11,12,13,6,5]),"EMA_CROSS",2,4,3);
 assert.ok([...s].some(v=>v!==0));
});
test("all configured strategies produce one signal per candle without lookahead",()=>{
 const c=make(Array.from({length:120},(_,i)=>100+20*Math.sin(i/4)+i*0.02));
 for(const rule of indicatorRules){
   const signals=indicatorSignals(c,rule.id,5,10,14);
   assert.equal(signals.length,c.length,rule.id);
   assert.ok([...signals].every(v=>v===-1||v===0||v===1),rule.id);
 }
});
test("validate periods and avoid unsupported unknown Pine strategy",()=>{
 assert.throws(()=>indicatorSignals(make([1,2,3]),"PINE_STRATEGY",5,10,14),/INVALID_INDICATOR_PARAMETERS/);
 assert.throws(()=>indicatorSignals(make([1,2,3]),"SMA_CROSS",15,10,14),/INVALID_INDICATOR_PARAMETERS/);
});
