import type { Candle } from "../market/types";
import { ema, sma, type Values } from "./engine.ts";
export type Formula = {field:"open"|"high"|"low"|"close"|"volume"} | {constant:number} | {op:"sma"|"ema";period:number;source:Formula} | {op:"add"|"sub"|"mul"|"div";left:Formula;right:Formula};
export function evaluateFormula(raw:unknown,c:Candle[],depth=0,budget={nodes:0}):Values {
  if(depth>8||++budget.nodes>64||!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid or overly complex formula");
  const x=raw as Record<string,unknown>;
  if(typeof x.field==="string"&&["open","high","low","close","volume"].includes(x.field))return c.map(v=>v[x.field as "open"|"high"|"low"|"close"|"volume"]);
  if(typeof x.constant==="number"&&Number.isFinite(x.constant))return c.map(()=>x.constant as number);
  if(x.op==="sma"||x.op==="ema"){const n=x.period;if(typeof n!=="number"||!Number.isInteger(n)||n<2||n>200)throw Error("Invalid period");const a=evaluateFormula(x.source,c,depth+1,budget);return x.op==="sma"?sma(a,n):ema(a,n);}
  if(typeof x.op==="string"&&["add","sub","mul","div"].includes(x.op)){const a=evaluateFormula(x.left,c,depth+1,budget),b=evaluateFormula(x.right,c,depth+1,budget);return a.map((v,i)=>{const w=b[i];if(v===null||w===null)return null;const y=x.op==="add"?v+w:x.op==="sub"?v-w:x.op==="mul"?v*w:w===0?null:v/w;return y!==null&&Number.isFinite(y)?y:null})}
  throw Error("Unsupported formula. JavaScript/Pine code is not executed.");
}
