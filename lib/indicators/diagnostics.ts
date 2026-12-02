import type { Candle } from "../market/types";
import { evaluateFormula } from "./formula.ts";
export function diagnoseFormula(formula:unknown,c:Candle[]){
  if(c.length<4)throw Error("At least four observations required");
  const full=evaluateFormula(formula,c),cut=Math.floor(c.length*.7),partial=evaluateFormula(formula,c.slice(0,cut));
  const causal=partial.every((v,i)=>v===full[i]),finite=full.filter(v=>v!==null&&Number.isFinite(v)).length;
  const changes=full.slice(1).flatMap((v,i)=>v===null||full[i]===null?[]:[Math.abs(v-full[i]!)]);
  const avgMove=changes.length?changes.reduce((s,x)=>s+x,0)/changes.length:null;
  return {observations:c.length,validOutputs:finite,warmupOrMissing:c.length-finite,prefixStability:causal?"PASS":"FAIL",meanAbsoluteChange:avgMove,profitability:"NOT_TESTED_NO_ENTRY_EXIT",claim:"Prefix invariance on this sample; not a comprehensive mathematical or repainting certification."};
}
