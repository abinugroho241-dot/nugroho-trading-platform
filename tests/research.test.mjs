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

import { metrics } from "../lib/strategy/metrics.ts";
import { walkForward } from "../lib/strategy/walk-forward.ts";
import { diagnoseFormula } from "../lib/indicators/diagnostics.ts";
test("walk-forward folds keep train strictly before test",()=>{const x=walkForward(fixture);assert.equal(x.folds.length,2);for(const fold of x.folds){assert.ok(fold.trainingEnd<fold.testStart);assert.ok(Number.isFinite(fold.candidateReturnPct));}assert.ok(x.folds[0].testEnd<x.folds[1].testStart)});
test("metrics and formula diagnostics have bounded semantics",()=>{const r=metrics(backtest(fixture,3,8),fixture);assert.equal(r.annualizedReturnPct,null);assert.ok(r.sharpe===null||Number.isFinite(r.sharpe));const d=diagnoseFormula({op:"ema",period:5,source:{field:"close"}},fixture);assert.equal(d.prefixStability,"PASS");assert.equal(d.validOutputs,96);assert.equal(d.profitability,"NOT_TESTED_NO_ENTRY_EXIT")});

import {runAdvanced} from "../lib/strategy/advanced.ts";
test("advanced direction, allocation, costs and next-bar execution",()=>{const config={rule:"SMA_CROSS",direction:"BOTH",fast:3,slow:8,period:14,allocationPct:50,stopPct:2,targetPct:4,feeBps:10,spreadBps:2,slippageBps:5};const r=runAdvanced(fixture,config);assert.equal(r.observations,100);assert.ok(r.closedTrades>0);assert.ok(r.trades.every(t=>["LONG","SHORT"].includes(t.side)&&t.quantity>0&&t.entryDate<=t.exitDate));assert.ok(Number.isFinite(r.final));assert.throws(()=>runAdvanced(fixture,{...config,allocationPct:120}));assert.ok(runAdvanced(fixture,{...config,direction:"SHORT"}).trades.every(t=>t.side==="SHORT"))});
