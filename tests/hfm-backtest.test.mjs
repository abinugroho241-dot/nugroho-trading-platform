import test from "node:test";
import assert from "node:assert/strict";
import {HFM_DEFAULT,costReport,hfmInputs,validateBrokerCosts} from "../lib/strategy/hfm-backtest.ts";
const script='strategy("lot")\nlotSize=input.float(0.01,"Lot")\ntradeQty = lotSize * 100\nstrategy.entry("BUY",strategy.long,qty=tradeQty)';
test("HFM lot override is scoped and preserves all other Pine inputs",()=>{
 assert.deepEqual(hfmInputs(script,{lotSize:0.01,rr:1.5},{...HFM_DEFAULT,lot:0.1}),{lotSize:0.1,rr:1.5});
 assert.throws(()=>hfmInputs('strategy("unknown")',{},HFM_DEFAULT),/lotSize/);
 assert.throws(()=>validateBrokerCosts({...HFM_DEFAULT,lot:0.015}),/kelipatan/);
});
test("roundtrip spread is USD 0.32 for 0.01 lot and USD 32 for 1 lot",()=>{
 const trade={direction:"long",entryTime:1000,exitTime:1060,entryPrice:3600,exitPrice:3607.5,qty:1,profit:7.5};
 assert.ok(Math.abs(costReport([trade],HFM_DEFAULT,1000).net-7.18)<1e-8);
 const r=costReport([{...trade,qty:100,profit:750}],{...HFM_DEFAULT,lot:1},1000);
 assert.equal(r.spreadCost,32);assert.equal(r.net,718);
 assert.throws(()=>costReport([trade],{...HFM_DEFAULT,lot:1},1000),/Ukuran fill/);
});
test("short loss and costs, including configurable UTC-date crossing",()=>{
 const t={direction:"short",entryTime:86340,exitTime:86460,entryPrice:3600,exitPrice:3605,qty:1,profit:-5};
 const r=costReport([t],{...HFM_DEFAULT,slippage:0.1,commissionPerLotSide:2,overnightPerLot:3},100);
 assert.ok(Math.abs(r.net+5.59)<1e-8);assert.equal(r.wins,0);assert.equal(r.losses,1);
});
