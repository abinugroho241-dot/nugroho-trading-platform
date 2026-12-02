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

test("named box coordinates retain exact prices, time and native transparency",()=>{
 const source=[
  '//@version=6',
  'indicator("Named box",overlay=true)',
  'if bar_index == 7',
  '    box.new(left=7, top=3610, right=15, bottom=3600, bgcolor=color.new(color.green,82), border_color=color.new(color.green,100))'
 ].join("\n");
 const r=runPineRuntime(source,candles,{});
 assert.equal(r.drawings.boxes.length,1);
 const b=r.drawings.boxes[0];
 assert.equal(b.top,3610);assert.equal(b.bottom,3600);
 assert.equal(b.fromIndex,7);assert.equal(b.toIndex,15);
 assert.notEqual(b.background,b.border);
});
test("Pine strategy named quantity, position history, bracket exits and actual TP SL boxes",()=>{
 const source=[
  '//@version=6',
  'strategy("Named orders and boxes",overlay=true)',
  'var float ep=na',
  'var float tp=na',
  'var float sl=na',
  'var int start=na',
  'var box reward=na',
  'var box risk=na',
  'qty=1',
  'if bar_index==7 and strategy.position_size==0',
  '    ep:=close',
  '    tp:=close+0.5',
  '    sl:=close-20',
  '    start:=bar_index',
  '    strategy.entry("BUY",strategy.long,qty=qty)',
  'newPosition=strategy.position_size!=0 and strategy.position_size[1]==0',
  'if newPosition and not na(ep)',
  '    reward:=box.new(left=start,top=tp,right=bar_index,bottom=ep,bgcolor=color.new(color.green,82))',
  '    risk:=box.new(left=start,top=ep,right=bar_index,bottom=sl,bgcolor=color.new(color.red,82))',
  'if strategy.position_size>0',
  '    strategy.exit("BUY EXIT","BUY",stop=sl,limit=tp)',
  '    if not na(reward)',
  '        box.set_right(reward,bar_index)',
  '    if not na(risk)',
  '        box.set_right(risk,bar_index)',
  'plotshape(bar_index==7,title="VALID BUY",text="BUY",style=shape.labelup,location=location.belowbar,color=color.green)',
  'plotshape(bar_index==19,title="VALID SELL",text="SELL",style=shape.labeldown,location=location.abovebar,color=color.red)'
 ].join("\n");
 const bars=candles.map((c,i)=>i===10?{...c,high:Math.max(c.high,candles[7].close+1)}:c);
 const r=runPineRuntime(source,bars,{});
 assert.ok(r.signals.some(s=>s.type==="BUY"));
 assert.equal(r.drawings.boxes.length,2,"actual native strategy boxes missing");
 assert.equal(r.drawings.boxes[0].top,bars[7].close+.5);
 assert.equal(r.drawings.boxes[1].bottom,bars[7].close-20);
 assert.ok(r.strategyMetrics.totalTrades>=1,"named bracket exit not executed");
 assert.ok(r.drawings.labels.some(x=>x.text==="BUY"&&x.atIndex===7&&x.anchor==="below"));
 assert.ok(r.drawings.labels.some(x=>x.text==="SELL"&&x.atIndex===19&&x.anchor==="above"));
 assert.equal(r.signals.filter(x=>x.type==="SELL").length,0,"setup SELL is not an executed order");
});
