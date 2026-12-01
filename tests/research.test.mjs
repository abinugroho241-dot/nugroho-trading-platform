import { test } from "node:test";
import assert from "node:assert/strict";
import { indicator,registry,sma,ema } from "../lib/indicators/engine.ts";
import { evaluateFormula } from "../lib/indicators/formula.ts";
import { backtest,evaluateCandidates } from "../lib/strategy/backtest.ts";
// Synthetic values solely for deterministic unit tests. Never used as market data.
const fixture=Array.from({length:100},(_,i)=>{const base=100+i*.1+5*Math.sin(i/4);return {date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),open:base,high:base+2,low:base-1,close:base+1,volume:100+i}});
test("SMA and EMA seeded calculations",()=>{assert.deepEqual(sma([1,2,3,4],3),[null,null,2,3]);assert.deepEqual(ema([1,2,3,4],3),[null,null,2,3]);});
test("all indicator calculations finite or null and length preserved",()=>{for(const [id] of registry){const r=indicator(id,fixture,14);assert.ok(Object.keys(r.lines).length);for(const values of Object.values(r.lines)){assert.equal(values.length,fixture.length);assert.ok(values.every(v=>v===null||Number.isFinite(v)));}}});
test("indicator outputs cannot change when future candles appended",()=>{for(const [id] of registry){const full=indicator(id,fixture,14),short=indicator(id,fixture.slice(0,70),14);for(const name of Object.keys(short.lines))assert.deepEqual(full.lines[name].slice(0,70),short.lines[name]);}});
test("forex volume-dependent indicators return null",()=>{const fx=fixture.map(c=>({...c,volume:null}));assert.ok(indicator("OBV",fx).lines.OBV.every(v=>v===null));assert.ok(indicator("VWAP",fx).lines.AnchoredVWAP.every(v=>v===null));});
test("declarative formula and rejection of executable syntax",()=>{assert.deepEqual(evaluateFormula({op:"sma",period:3,source:{field:"close"}},fixture),sma(fixture.map(c=>c.close),3));assert.throws(()=>evaluateFormula({op:"eval",source:"1+1"},fixture));});
test("backtest uses next-open fills and fees",()=>{const r=backtest(fixture,3,8,10000,10,5);assert.equal(r.observations,100);assert.equal(r.execution,"NEXT_BAR_OPEN");assert.ok(r.trades.length>0);for(const t of r.trades){const entry=fixture.find(c=>c.date===t.entryDate);assert.ok(Math.abs(t.entry-entry.open*1.0005)<1e-9);assert.ok(t.entryDate<t.exitDate)}assert.ok(r.maxDrawdownPct>=0);});
test("independent holdout and invalid parameters",()=>{const r=evaluateCandidates(fixture);assert.equal(r.trainObservations,70);assert.equal(r.testObservations,30);assert.equal(r.approval,"REQUIRED");assert.throws(()=>backtest(fixture,20,5));});
