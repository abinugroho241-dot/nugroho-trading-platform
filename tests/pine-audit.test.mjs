import test from "node:test";
import assert from "node:assert/strict";
import {auditPineSource,MAX_PINE_SOURCE_CHARS} from "../lib/indicators/pine-audit.ts";

test("recognizes large multi-line Pine strategy without enforcing old 12k editor limit",()=>{
 const script='//@version=6\nstrategy("Forex High-Confidence Scalping V1.2",\n overlay=true,\n initial_capital=1000000)\n' + 
  'length = input.int(20)\n'.repeat(1500) +
  'strategy.entry("Buy", strategy.long)\n';
 assert.ok(script.length>12000);
 const result=auditPineSource(script);
 assert.equal(result.kind,"strategy");
 assert.equal(result.title,"Forex High-Confidence Scalping V1.2");
 assert.equal(result.version,"6");
 assert.equal(result.executableInNtp,false);
 assert.ok(result.issues.some(x=>x.feature==="strategy()"));
 assert.ok(result.issues.some(x=>x.feature==="strategy.*"));
 assert.equal(result.characters,script.length);
});
test("classifies indicator subset without claiming compiler success",()=>{
 const r=auditPineSource('//@version=6\nindicator("Example", overlay=true)\nlength = input.int(10)\nx=ta.sma(close, length)\nplot(x)');
 assert.equal(r.kind,"indicator");
 assert.equal(r.issues.length,0);
 assert.equal(r.executableInNtp,true);
});
test("marks unsupported TradingView features with line numbers",()=>{
 const r=auditPineSource('//@version=6\nstrategy("Advanced")\na=request.security(syminfo.tickerid,"60",close)\nif hour(time) > 9\n  strategy.exit("SL", "Buy")');
 assert.ok(r.issues.some(x=>x.feature==="request.*"&&x.line===3));
 assert.ok(r.issues.some(x=>x.feature==="Pine conditionals"&&x.line===4));
 assert.ok(r.issues.some(x=>x.feature==="strategy.*"&&x.line===5));
});
test("caps source size safely",()=>{
 assert.throws(()=>auditPineSource("x".repeat(MAX_PINE_SOURCE_CHARS+1)),/exceeds/);
});
