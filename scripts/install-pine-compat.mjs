import {readFileSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
const require=createRequire(import.meta.url);
const dist=dirname(require.resolve("@quanttrade/pinescript"));
const enginePath=join(dist,"runtime","engine.js");
let engine=readFileSync(enginePath,"utf8");
const marker="/* NTP strategy integration v1 */";
if(!engine.includes(marker)){
 const anchors=[
  ["const winCtx = windowedContext.ctx;","const winCtx = windowedContext.ctx;\n            "+marker+"\n            windowedContext.strategyEngine.ntpConfigure(initialInputs?.__ntpStrategyConfig);"],
  ["windowedContext.executeFn();","windowedContext.executeFn();\n                        windowedContext.strategyEngine.ntpFinishBar();"]
 ];
 for(const [a,b] of anchors){
  if(engine.split(a).length!==2)throw Error("PINE_DEPENDENCY_CHANGED: "+a);
  engine=engine.replace(a,b);
 }
 // Fail rather than silently swallow per-bar errors; preserves any earlier runtime error handling.
 const pattern=/if \(i === bars\.length - 1 \|\| i === 0\) \{\s*console\.error\([^;]*;\s*\}/;
 if(!pattern.test(engine))throw Error("PINE_ERROR_HANDLER_CHANGED");
 // Report each bar failure to the existing adapter; keep partial chart output visibly flagged.
 engine=engine.replace(pattern,'console.error("[Bar "+i+" Error]", e);');
 writeFileSync(enginePath,engine);
}
writeFileSync(join(dist,"runtime","builtins","strategy.js"),readFileSync(new URL("./ntp-pine-strategy.cjs",import.meta.url),"utf8"));
// Override only ATR, keeping all other upstream TA implementations.
const taPath=join(dist,"runtime","builtins","ta.js");
let ta=readFileSync(taPath,"utf8");
const atrMarker="/* NTP ATR v1 */";
if(!ta.includes(atrMarker)){
 ta+="\n"+atrMarker+"\nconst ntpOriginalTa=exports.createTaModule;\n"+
  "exports.createTaModule=function(...args){return require('./ntp-atr.cjs').installAtr(ntpOriginalTa(...args),args[0]);};\n";
 writeFileSync(taPath,ta);
}
writeFileSync(join(dist,"runtime","builtins","ntp-atr.cjs"),readFileSync(new URL("./ntp-pine-atr.cjs",import.meta.url),"utf8"));
console.log("NTP Pine simulator compatibility installed");
