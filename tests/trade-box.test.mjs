import test from "node:test";
import assert from "node:assert/strict";
import {validateTradeBox,suggestedTradeBox,moveTradePrice} from "../lib/chart/trade-box.ts";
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

test("Entry can be dragged exactly to user-selected XAUUSD level",()=>{
 const box=suggestedTradeBox(3650.25,"long",.5,2);
 const moved=moveTradePrice(box,"entry",3671.235678);
 assert.equal(moved.entry,3671.23568);
 assert.equal(Number((moved.takeProfit-moved.entry).toFixed(4)),Number((box.takeProfit-box.entry).toFixed(4)));
 assert.equal(Number((moved.entry-moved.stopLoss).toFixed(4)),Number((box.entry-box.stopLoss).toFixed(4)));
 assert.ok(validateTradeBox(moved).ratio>0);
});
test("TP and SL move independently; crossing entry is forbidden",()=>{
 const b=suggestedTradeBox(3650,"short",.5,2);
 const stop=moveTradePrice(b,"stopLoss",3655.56789);
 assert.equal(stop.stopLoss,3655.56789);
 assert.equal(stop.entry,b.entry);
 assert.throws(()=>moveTradePrice(b,"takeProfit",3660),/SHORT/);
 assert.throws(()=>moveTradePrice(b,"entry",0),/INVALID_TRADE_PRICE/);
});
