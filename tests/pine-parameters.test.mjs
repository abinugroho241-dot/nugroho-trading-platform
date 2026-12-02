import test from "node:test";
import assert from "node:assert/strict";
import {inspectPineInputs,inspectPineProperties,updatePineProperty} from "../lib/indicators/pine-parameters.ts";
const script=`//@version=6
strategy("Forex Scalper",overlay=true,
    pyramiding=0,initial_capital=1000000,process_orders_on_close=true)
swingLength=input.int(5, "Swing Length", group="01. MARKET STRUCTURE", minval=2)
showBOS=input.bool(true, "Show BOS", group="01. MARKET STRUCTURE")
emaPull=input.int(20, "EMA Pullback", group="02. TREND FILTER")
risk=input.float(1.5, "ATR Multiplier", group="03. ADAPTIVE RISK", minval=0.1, step=0.1)
lineColor=input.color(color.aqua, "Line Color", group="04. STYLE")`;
test("extract grouped inputs from user-style Pine strategy screenshot",()=>{
 const items=inspectPineInputs(script);
 assert.equal(items.length,5);
 assert.equal(items[0].title,"Swing Length");
 assert.equal(items[0].group,"01. MARKET STRUCTURE");
 assert.equal(items[1].defaultValue,true);
 assert.equal(items[3].defaultValue,1.5);
 assert.equal(items[4].defaultValue,"#22d3ee");
});
test("read and change strategy properties without losing others",()=>{
 const fields=inspectPineProperties(script);
 assert.ok(fields.some(f=>f.key==="initial_capital"&&f.value==="1000000"));
 const updated=updatePineProperty(script,"pyramiding","2");
 assert.match(updated,/pyramiding=2/);
 assert.match(updated,/initial_capital=1000000/);
 assert.match(updated,/Show BOS/);
});
test("unsafe values are rejected",()=>{
 assert.throws(()=>updatePineProperty(script,"pyramiding","fetch('x')"),/INVALID_PROPERTY_VALUE/);
 assert.throws(()=>updatePineProperty(script,"irrelevant","5"),/UNSUPPORTED_PINE_PROPERTY/);
});
