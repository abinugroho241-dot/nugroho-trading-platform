import test from "node:test";
import assert from "node:assert/strict";
import {upsertIndicator} from "../lib/indicators/saved-library.ts";
import {plotCrossSignals,runSavedBacktest} from "../lib/strategy/plot-backtest.ts";
import {registry} from "../lib/indicators/engine.ts";
import {inspectPineInputs} from "../lib/indicators/pine-parameters.ts";
import {normalizePineTimestampLiterals} from "../lib/indicators/pine-compat.ts";
const candles=Array.from({length:220},(_,i)=>{const price=100+Math.sin(i/8)*12+i*.03;return {date:new Date(Date.UTC(2025,0,2,0,i)).toISOString(),open:price-.2,high:price+1,low:price-1,close:price,volume:100+i}});
const config={rule:"SMA_CROSS",direction:"BOTH",fast:5,slow:10,period:14,allocationPct:25,stopPct:2,targetPct:4,feeBps:2,spreadBps:1,slippageBps:1};
const rule={plot:"",comparison:"price",threshold:50,invert:false};
test("all 16 native indicators can be backtested with explicit plot rule and real volume",()=>{
 for(const [indicator] of registry){
  const v=runSavedBacktest(candles,{kind:"builtin",indicator,period:14},config,rule,10000);
  assert.equal(v.kind,"indicator",indicator);
  assert.equal(v.result.observations,candles.length);
  assert.ok(Number.isFinite(v.result.returnPct),indicator);
 }
});
test("saved library updates existing named configuration without duplicates",()=>{
 const p={kind:"builtin",id:"a",name:"EMA",indicator:"EMA",period:20,color:"#123456",created:"2026-12-02"};
 const n=upsertIndicator([p],{...p,id:"b",period:50});
 assert.equal(n.length,1);assert.equal(n[0].id,"a");assert.equal(n[0].period,50);
});
test("explicit threshold crossing works without look-ahead",()=>{
 const signal=plotCrossSignals(candles.slice(0,4),[40,60,70,30],{...rule,comparison:"threshold",threshold:50});
 assert.deepEqual([...signal],[0,1,0,-1]);
});
test("date filter literal and group constants in supplied Pine style",()=>{
 const script=['g6 = "06. BACKTEST DATE"','startDate = input.time(timestamp("01 Jan 2025 00:00 +0700"), "Start Date", group=g6)'].join("\n");
 const p=inspectPineInputs(script)[0];
 assert.equal(p.type,"time");assert.equal(p.group,"06. BACKTEST DATE");
 assert.equal(p.defaultValue,Date.parse("2024-12-31T17:00:00Z"));
 assert.match(normalizePineTimestampLiterals(script),new RegExp(String(p.defaultValue)));
});
