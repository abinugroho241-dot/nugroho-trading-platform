import test from "node:test";
import assert from "node:assert/strict";
import {runPineRuntime} from "../lib/indicators/pine-runtime-adapter.ts";

const candles=Array.from({length:45},(_,i)=>{
 const price=3600+3*Math.sin(i/5)+i*.15;
 return {date:new Date(Date.UTC(2025,0,1,0,i)).toISOString(),
 open:price-.25,high:price+1,low:price-1,close:price,volume:100};
});
test("Pine native box.new line.new label.new objects survive the NTP adapter",()=>{
 const source=`//@version=6
indicator("Market Structure Example", overlay=true)
if bar_index == 7
    label.new(7, high + 2, "BOS")
    line.new(7, close, 15, close)
    box.new(7, high + 4, 15, low - 4)`;
 const result=runPineRuntime(source,candles,{});
 assert.equal(result.observations,45);
 assert.equal(result.drawings.labels.length,1,"native Pine BOS label missing");
 assert.equal(result.drawings.lines.length,1,"native Pine structure line missing");
 assert.equal(result.drawings.boxes.length,1,"native Pine price box missing");
 assert.equal(result.drawings.labels[0].text,"BOS");
 assert.equal(result.drawings.boxes[0].from,Date.parse(candles[7].date)/1000);
 assert.equal(result.drawings.boxes[0].to,Date.parse(candles[15].date)/1000);
});

test("indicator-only structure plotshape is not a broker SELL order",()=>{
 const source=[
  '//@version=6',
  'indicator("Structure",overlay=true)',
  'plotshape(bar_index == 7,title="CHoCH",text="CHoCH",location=location.abovebar)'
 ].join("\n");
 const run=runPineRuntime(source,candles,{});
 assert.equal(run.signals.length,0);
 assert.ok(run.drawings.labels.some(x=>x.text==="CHoCH"));
});
