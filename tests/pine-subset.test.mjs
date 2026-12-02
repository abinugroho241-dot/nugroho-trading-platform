import test from "node:test";
import assert from "node:assert/strict";
import {compilePineSubset,runPineSubset,DEFAULT_PINE} from "../lib/indicators/pine-subset.ts";
const candles=Array.from({length:50},(_,i)=>({date:new Date(Date.UTC(2025,0,1,0,i)).toISOString(),open:i+1,high:i+2,low:i,close:i+1,volume:null}));
test("compile Pine v6 subset with inputs, plots, colors",()=>{
 const p=compilePineSubset(DEFAULT_PINE);
 assert.equal(p.overlay,true);assert.equal(p.inputs.length,2);assert.equal(p.plots.length,2);
 assert.equal(p.plots[0].color,"#22d3ee");
 const data=runPineSubset(p,candles);
 assert.equal(data.length,2);
 assert.equal(data[1].values.at(-1),40);
 assert.notEqual(data[0].values.at(-1),runPineSubset(p,candles,{fastLength:20})[0].values.at(-1));
});
test("reject arbitrary JavaScript and unsupported Pine",()=>{
 assert.throws(()=>compilePineSubset('indicator("unsafe")\neval("hi")\nplot(close)'),/Unsupported Pine statement/);
 assert.throws(()=>compilePineSubset('indicator("bad")\nx = ta.sma(close, 10)\nplot(unknownSeries)'),/declared series/);
});
test("reject period out of range",()=>{
 const p=compilePineSubset(DEFAULT_PINE);
 assert.throws(()=>runPineSubset(p,candles,{fastLength:999}),/Invalid Pine input/);
});

test("support inline ta.ema plot and shorttitle",()=>{
 const script='//@version=6\nindicator("Quick EMA", shorttitle="QEMA", overlay=true)\nlength = input.int(9, "Length")\nplot(ta.ema(close, length), title="EMA9", color=color.teal)\nplot(close, title="Price")';
 const program=compilePineSubset(script);
 assert.equal(program.plots.length,2);
 assert.equal(program.overlay,true);
 const lines=runPineSubset(program,candles,{length:12});
 assert.equal(lines.length,2);
 assert.equal(lines[1].values.at(-1),50);
});
