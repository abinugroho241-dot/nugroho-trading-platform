import test from "node:test";
import assert from "node:assert/strict";
import {runPineRuntime} from "../lib/indicators/pine-runtime-adapter.ts";
import {mergeConfirmedHistory} from "../lib/market/confirmed-history.ts";
const mk=(i,p,spread=1)=>({date:new Date(Date.UTC(2026,11,2,0,i)).toISOString(),open:p,high:p+spread,low:p-spread,close:p,volume:100});
test("conditional cross of close and EMA uses the immediately preceding market bar",()=>{
 const prices=[100,110,120,130,100,110,120,130,90,91,95,110,111,90,95,120,100,105,110,90];
 const bars=prices.map((p,i)=>mk(i,p));
 const source=['//@version=6','indicator("Conditional cross",overlay=true)','e=ta.ema(close,3)','var bool hit=false','hit:=false','if bar_index % 2 == 0','    hit:=ta.crossunder(close,e)','plot(hit?1:0,title="Hit")'].join("\n");
 let prev=prices[0],expected=[];
 for(let i=0;i<prices.length;i++){
  const ema=i===0?prices[i]:prev*.5+prices[i]*.5;
  expected.push(i>0&&i%2===0&&prices[i]<ema&&prices[i-1]>=prev?1:0);prev=ema;
 }
 assert.deepEqual(runPineRuntime(source,bars,{}).plots[0].values,expected);
});
test("Pine ATR uses SMA seed and then Wilder smoothing",()=>{
 const bars=Array.from({length:20},(_,i)=>mk(i,100+i,i===3?3:1));
 const script=['//@version=6','indicator("ATR")','plot(ta.atr(5),title="ATR")'].join("\n");
 const values=runPineRuntime(script,bars,{}).plots[0].values;
 const tr=bars.map((b,i)=>i?Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)):b.high-b.low);
 assert.deepEqual(values.slice(0,4),[null,null,null,null]);
 let expected=tr.slice(0,5).reduce((a,b)=>a+b,0)/5;
 assert.ok(Math.abs(values[4]-expected)<1e-8);
 for(let i=5;i<bars.length;i++){expected=(4*expected+tr[i])/5;assert.ok(Math.abs(values[i]-expected)<1e-8)}
});
test("provider history refresh appends closed bars without admitting active candle",()=>{
 const a=[mk(0,100),mk(1,101),mk(2,102)];
 const b=[mk(1,101),mk(2,103),mk(3,104),mk(4,105)];
 const c=mergeConfirmedHistory(a,b,b[3].date);
 assert.equal(c.length,4);assert.equal(c[0].date,a[0].date);assert.equal(c[2].close,103);
 assert.equal(c[3].date,b[2].date);
 assert.equal(mergeConfirmedHistory(c,b,b[3].date),c);
});
