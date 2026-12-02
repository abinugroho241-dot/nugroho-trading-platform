import test from "node:test";
import assert from "node:assert/strict";
import engineModule from "../scripts/ntp-pine-strategy.cjs";
import {runPineRuntime} from "../lib/indicators/pine-runtime-adapter.ts";
const {createStrategyEngine}=engineModule;
test("same-close entry and closed trade accessors use actual fills and entry ID",()=>{
 const s=createStrategyEngine();s.ntpConfigure({capital:1000000,onClose:true});
 s.processBar(0,100,103,98,102,1700000000);s.entry("BUY","long",1);s.ntpFinishBar();
 assert.equal(s.position_avg_price,102);assert.equal(s.equity,1000000);
 s.processBar(1,102,104,101,103,1700000060);s.exit("BUY EXIT","BUY",0,0,106,99);s.ntpFinishBar();
 s.processBar(2,103,107,102,106,1700000120);s.ntpFinishBar();
 assert.equal(s.closedtrades,1);assert.equal(s.ntp_entry_id(0),"BUY");
 assert.equal(s.ntp_entry_time(0),1700000000000);assert.equal(s.ntp_profit(0),4);
 assert.equal(s.getResult().signals.at(-1).reason,"BUY EXIT");
});
test("stale sibling stop from closed position cannot exit later trade with same entry ID",()=>{
 const s=createStrategyEngine();s.ntpConfigure({onClose:true});
 s.processBar(0,100,102,98,100,1);s.entry("BUY","long",1);s.ntpFinishBar();
 s.processBar(1,100,101,99,100,2);s.exit("BUY EXIT","BUY",0,0,105,95);s.ntpFinishBar();
 s.processBar(2,100,106,99,105,3);s.ntpFinishBar();assert.equal(s.closedtrades,1);
 s.processBar(3,101,102,100,101,4);s.entry("BUY","long",1);s.ntpFinishBar();
 s.processBar(4,101,102,90,92,5);s.ntpFinishBar();assert.equal(s.position_size,1);assert.equal(s.closedtrades,1);
});
test("Pine end-of-history trade analyzer uses closedtrades entry time, ID and actual profit",()=>{
 const source=[
 '//@version=6',
 'strategy("Analyzer regression",overlay=true,initial_capital=1000000,process_orders_on_close=true)',
 'if bar_index==7',
 '    strategy.entry("BUY",strategy.long,qty=1)',
 'if bar_index==9',
 '    strategy.exit("BUY EXIT","BUY",limit=120,stop=90)',
 'if bar_index==15',
 '    strategy.close_all(comment="END")',
 'plot(strategy.closedtrades,title="Count")',
 'plot(strategy.closedtrades > 0 ? strategy.closedtrades.entry_time(0) : na,title="Entry ms")',
 'plot(strategy.closedtrades > 0 ? strategy.closedtrades.profit(0) : na,title="P/L")',
 'plot(strategy.closedtrades > 0 and strategy.closedtrades.entry_id(0)=="BUY" ? 1 : 0,title="ID")'
 ].join("\n");
 const bars=Array.from({length:25},(_,i)=>({date:new Date(Date.UTC(2026,11,2,1,i)).toISOString(),open:100+i*.1,high:101+i*.1,low:99+i*.1,close:100.5+i*.1,volume:100}));
 const r=runPineRuntime(source,bars,{});
 assert.equal(r.strategyMetrics.totalTrades,1);
 assert.equal(r.drawings.trades[0].entryPrice,bars[7].close);
 assert.equal(r.plots.find(p=>p.name==="Entry ms").values.at(-1),Date.parse(bars[7].date));
 assert.equal(r.plots.find(p=>p.name==="ID").values.at(-1),1);
 assert.ok(!r.warnings.some(x=>x.includes("Error")));
 assert.ok(r.signals.some(x=>x.type==="CLOSE"&&x.reason==="BUY EXIT"));
});
