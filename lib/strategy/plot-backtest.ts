import type {Candle} from "../market/types";
import {indicator,type IndicatorId,type Values} from "../indicators/engine.ts";
import {evaluateFormula} from "../indicators/formula.ts";
import {compilePineSubset,runPineSubset} from "../indicators/pine-subset.ts";
import {runPineRuntime} from "../indicators/pine-runtime-adapter.ts";
import type {SavedIndicator,InputValues} from "../indicators/saved-library";
import {runAdvanced,type StrategyConfig} from "./advanced.ts";
import {costReport,hfmInputs,type BrokerCosts} from "./hfm-backtest.ts";
import {pineExecutionConfig} from "../indicators/pine-parameters.ts";
export type TestSource=
 {kind:"builtin";indicator:IndicatorId;period:number}|
 {kind:"formula";formula:string}|
 {kind:"pine";source:string;inputs:InputValues};
export type PlotRule={plot:string;comparison:"price"|"threshold";threshold:number;invert:boolean};
export function plotCrossSignals(c:Candle[],v:Values,rule:PlotRule):Int8Array{
 if(v.length!==c.length)throw Error("PLOT_LENGTH_MISMATCH");
 if(rule.comparison==="threshold"&&!Number.isFinite(rule.threshold))throw Error("INVALID_THRESHOLD");
 const out=new Int8Array(c.length);
 let valid=0;
 for(let i=1;i<c.length;i++){
  const a=v[i],b=v[i-1];
  if(a===null||b===null||!Number.isFinite(a)||!Number.isFinite(b))continue;
  valid++;
  const d=rule.comparison==="price"?c[i].close-a:a-rule.threshold;
  const prev=rule.comparison==="price"?c[i-1].close-b:b-rule.threshold;
  const signal=prev<=0&&d>0?1:prev>=0&&d<0?-1:0;
  out[i]=rule.invert?-signal:signal;
 }
 if(valid===0)throw Error("NO_VALID_PLOT_VALUES: periksa periode dan volume asli");
 return out;
}
export function runSavedBacktest(c:Candle[],source:TestSource,config:StrategyConfig,rule:PlotRule,initial:number,broker?:BrokerCosts){
 let plots:{name:string;values:Values}[];
 if(source.kind==="builtin"){
  if(["VWAP","OBV"].includes(source.indicator)&&c.some(x=>x.volume===null))
   throw Error("VOLUME_REQUIRED: data volume tidak lengkap");
  plots=Object.entries(indicator(source.indicator,c,source.period).lines).map(([name,values])=>({name,values}));
 }else if(source.kind==="formula"){
  plots=[{name:"Formula",values:evaluateFormula(JSON.parse(source.formula),c)}];
 }else{
  if(/^\s*strategy\s*\(/m.test(source.source)){
   if(c.length>5000)throw Error("PINE_LIMIT: pilih rentang maksimal 5.000 candle; tidak ada pemotongan data diam-diam.");
   const inputs=broker?hfmInputs(source.source,source.inputs,broker):source.inputs;
   const result=runPineRuntime(source.source,c,inputs);
   if(!result.strategyMetrics)throw Error("PINE_STRATEGY_METRICS_UNAVAILABLE");
   let hfm:ReturnType<typeof costReport>|undefined;
   if(broker){
    if(result.warnings?.length)throw Error("Audit HFM dihentikan: "+result.warnings.join(" | "));
    if(!result.auditTrades||result.auditTrades.length!==result.strategyMetrics.totalTrades)throw Error("Ledger transaksi lengkap belum tersedia.");
    hfm=costReport(result.auditTrades,broker,pineExecutionConfig(source.source).capital);
   }
   return {kind:"strategy" as const,result,hfm};
  }
  try{
   const p=compilePineSubset(source.source);
   const numeric=Object.fromEntries(Object.entries(source.inputs).filter(([,v])=>typeof v==="number")) as Record<string,number>;
   plots=runPineSubset(p,c,numeric);
  }catch{
   if(c.length>5000)throw Error("PINE_LIMIT: indikator kompleks maksimal 5.000 candle per eksekusi.");
   plots=runPineRuntime(source.source,c,source.inputs).plots;
  }
 }
 if(!plots.length)throw Error("NO_NUMERIC_PLOT: indikator ini memerlukan aturan sinyal yang didukung.");
 const plot=rule.plot?plots.find(p=>p.name===rule.plot):plots[0];
 if(!plot)throw Error("PLOT_NOT_FOUND: "+rule.plot);
 const result=runAdvanced(c,config,initial,plotCrossSignals(c,plot.values,rule));
 return {kind:"indicator" as const,result,plot:plot.name,plots:plots.map(p=>p.name)};
}
