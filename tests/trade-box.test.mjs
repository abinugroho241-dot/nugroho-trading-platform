import test from "node:test";
import assert from "node:assert/strict";
import {validateTradeBox,suggestedTradeBox} from "../lib/chart/trade-box.ts";
test("LONG box calculates risk/reward",()=>{
 const b=suggestedTradeBox(3000,"long",1,2);
 const m=validateTradeBox(b);
 assert.equal(m.ratio,2);assert.equal(m.risk,30);assert.equal(m.reward,60);
});
test("SHORT box reverses target and stop",()=>{
 const b=suggestedTradeBox(3000,"short",1,3);
 const m=validateTradeBox(b);
 assert.equal(m.ratio,3);assert.equal(b.takeProfit,2910);assert.equal(b.stopLoss,3030);
});
test("inverted box is rejected, not drawn",()=>{
 assert.throws(()=>validateTradeBox({enabled:true,side:"long",entry:3000,takeProfit:2990,stopLoss:3010}),/LONG/);
 assert.throws(()=>validateTradeBox({enabled:true,side:"short",entry:3000,takeProfit:3100,stopLoss:2900}),/SHORT/);
});
