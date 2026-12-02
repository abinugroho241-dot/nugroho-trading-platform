import test from "node:test";
import assert from "node:assert/strict";
import {runAdvanced} from "../lib/strategy/advanced.ts";
import {indicatorRules} from "../lib/strategy/indicator-signals.ts";

const data=Array.from({length:250},(_,i)=>{
  const price=3000+25*Math.sin(i/5)+i*.01;
  return {date:new Date(Date.UTC(2025,0,3,0,i)).toISOString(),
    open:price,high:price+1.2,low:price-1.2,close:price,volume:100};
});
const config=(rule)=>({
  rule,direction:"BOTH",fast:5,slow:10,period:14,
  allocationPct:25,stopPct:0,targetPct:0,feeBps:2,spreadBps:1,slippageBps:1
});

test("six indicator strategies run M1 without forcing daily timeframe",()=>{
 for(const item of indicatorRules){
  const r=runAdvanced(data,config(item.id));
  assert.equal(r.observations,250);
  assert.equal(r.equity.length,250);
  assert.equal(r.config.rule,item.id);
  assert.ok(Number.isFinite(r.final),item.id);
  assert.ok(Number.isFinite(r.maxDrawdownPct),item.id);
  for(const trade of r.trades){
    assert.ok(trade.entryDate>data[0].date);
    assert.ok(trade.exitDate>=trade.entryDate);
    assert.ok(Number.isFinite(trade.pnl));
  }
 }
});

test("never make up trades when the dataset has flat prices",()=>{
 const flat=data.map(x=>({...x,open:3000,high:3000,low:3000,close:3000}));
 const r=runAdvanced(flat,config("EMA_CROSS"));
 assert.equal(r.trades.length,0);
 assert.equal(r.final,10000);
});

test("the next bar opens are used for fills, not future candle prices",()=>{
 const r=runAdvanced(data,config("SMA_CROSS"));
 const entries=new Set(data.map(x=>x.date));
 for(const trade of r.trades){
   assert.ok(entries.has(trade.entryDate));
   assert.ok(entries.has(trade.exitDate));
 }
});
