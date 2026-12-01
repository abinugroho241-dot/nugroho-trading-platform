import test from "node:test";
import assert from "node:assert/strict";
import {inspectPineSource,MAX_PINE_SOURCE_CHARACTERS} from "../lib/indicators/pine-inspector.ts";

test("advanced multiline Pine v6 strategy is recognized beyond old 12000 characters",()=>{
 const script=`//@version=6
strategy("Forex High-Confidence Scalping V1.2 | ADVANCED BACKTEST + MANUAL HOUR FILTER",
  overlay=true,
  pyramiding=0,
  initial_capital=1000000,
  default_qty_type=strategy.fixed,
  margin_long=0,
  margin_short=0,
  process_orders_on_close=true,
  max_lines_count=300,
  max_labels_count=300,
  max_boxes_count=200)
len = input.int(9, "Length")
if hour(time) > 9
    strategy.entry("long", strategy.long)
    strategy.exit("TP", "long", limit=close+10, stop=close-10)
` + "// script documentation\n".repeat(650);
 assert.ok(script.length>12000);
 const result=inspectPineSource(script);
 assert.equal(result.kind,"strategy");
 assert.equal(result.version,6);
 assert.equal(result.entryCount,1);
 assert.equal(result.exitCount,1);
 assert.equal(result.mode,"STRATEGY_INSPECTION_ONLY");
 assert.equal(result.inputCount,1);
 assert.equal(result.title?.startsWith("Forex High-Confidence"),true);
});
test("normal indicator is recognized but not overstated as executed",()=>{
 const result=inspectPineSource('//@version=6\nindicator("EMA",overlay=true)\nplot(ta.ema(close, 9))');
 assert.equal(result.kind,"indicator");
 assert.equal(result.mode,"INDICATOR_SUBSET_CANDIDATE");
 assert.equal(result.plotCount,1);
});
test("reject overly large input safely",()=>{
 assert.throws(()=>inspectPineSource("a".repeat(MAX_PINE_SOURCE_CHARACTERS+1)),/256 KiB/);
});
