import {normalizePineTimestampLiterals,normalizePineRuntimeTimeAndHistory,normalizePineSeriesCross} from "./pine-compat.ts";
import {bindPineInputIds,bindPineNamedRuntimeArgs,bindPineClosedTradeAccessors,pineExecutionConfig} from "./pine-parameters.ts";
import type {Candle} from "../market/types";
import {PineScriptRunner} from "@quanttrade/pinescript";
import {normalizePineDrawings,normalizePinePlotshapeLabels,type PineDrawings} from "./pine-visuals.ts";

export type RuntimePinePlot={name:string;color:string;width:number;values:(number|null)[]};
export type RuntimePineSignal={time:number;type:"BUY"|"SELL"|"CLOSE";reason:string;price?:number};
export type RuntimePineResult={
  name:string;plots:RuntimePinePlot[];signals:RuntimePineSignal[];
  strategyMetrics?:{netProfit:number;winRate:number;profitFactor:number;maxDrawdown:number;totalTrades:number};
  observations:number;
  auditSignals?:RuntimePineSignal[];
  auditTrades?:import("../strategy/hfm-backtest").AuditTrade[];
  drawings:PineDrawings;
  warnings?:string[];
  caveat:string;
};
const colors:Record<string,string>={aqua:"#22d3ee",orange:"#f97316",green:"#22c55e",
  red:"#ef4444",blue:"#3b82f6",yellow:"#facc15",lime:"#84cc16",
  purple:"#a855f7",white:"#e2e8f0",fuchsia:"#e879f9",teal:"#14b8a6"};
export function normalizePineColor(color:string):string{
  if(/^#[0-9a-f]{6}$/i.test(color))return color;
  const key=color.toLowerCase().replace(/^color\./,"");
  return colors[key]??"#38bdf8";
}
export function runPineRuntime(
  source:string,candles:Candle[],inputs:Record<string,number|string|boolean>
):RuntimePineResult{
  if(typeof source!=="string"||source.length>200000)throw Error("PINE_SOURCE_LIMIT");
  if(!Array.isArray(candles)||candles.length<10||candles.length>5000)
    throw Error("PINE_BAR_LIMIT_10_TO_5000");
  if(Object.keys(inputs).length>120)throw Error("PINE_INPUT_LIMIT");
  const bars=candles.map(c=>{
    const time=Date.parse(c.date)/1000;
    if(!Number.isFinite(time)||![c.open,c.high,c.low,c.close].every(Number.isFinite))
      throw Error("INVALID_PINE_CANDLE");
    return {time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume??0};
  });
  for(let i=1;i<bars.length;i++)if(bars[i].time<=bars[i-1].time)
    throw Error("NON_MONOTONIC_PINE_CANDLES");
  let stepMs=Infinity;
  for(let i=1;i<bars.length;i++)stepMs=Math.min(stepMs,(bars[i].time-bars[i-1].time)*1000);
  const normalizedSource=bindPineClosedTradeAccessors(bindPineNamedRuntimeArgs(bindPineInputIds(normalizePineRuntimeTimeAndHistory(normalizePineSeriesCross(normalizePineTimestampLiterals(source)),stepMs))));
  const warnings:string[]=[];
  if(/\b(?:commission_value|slippage)\s*=\s*(?!0(?:\D|$))/.test(source))warnings.push("Komisi/slippage Pine belum diterapkan oleh simulator OHLC.");
  if(/\bpyramiding\s*=\s*[1-9]/.test(source))warnings.push("Simulator saat ini hanya mendukung satu posisi bersih (pyramiding=0).");
  if(/\bstrategy\.closedtrades\./.test(normalizedSource))warnings.push("Sebagian accessor closedtrades belum didukung.");
  const validation=PineScriptRunner.validate(normalizedSource);
  if(!validation.valid)throw Error("PINE_COMPILATION: "+validation.errors.slice(0,4).join(" | ").slice(0,900));
  // Upstream may log rather than throw a per-bar error. Capture reported errors in
  // this synchronous, isolated calculation, then restore the original logger.
  const originalError=console.error;
  let result:ReturnType<typeof PineScriptRunner.run>;
  try{
    console.error=(...args:unknown[])=>{
      if(typeof args[0]==="string"&&/^\[Bar \d+ Error\]/.test(args[0])){
        if(warnings.length<12)warnings.push(args.map(v=>v instanceof Error?v.message:String(v)).join(" ").slice(0,300));
      }else originalError(...args);
    };
    result=PineScriptRunner.run(normalizedSource,bars,{...inputs,__ntpStrategyConfig:pineExecutionConfig(source)});
  }finally{console.error=originalError}
  if(!result.success)throw Error("PINE_RUNTIME: "+result.errors.slice(0,4).join(" | ").slice(0,900));
  const index=new Map(bars.map((b,i)=>[b.time,i]));
  const plots=(result.plots??[]).slice(0,12).map((p,indexNum)=>{
    const values:(number|null)[]=new Array(candles.length).fill(null);
    for(const point of p.data??[]){
      const i=index.get(point.time);
      if(i!==undefined&&Number.isFinite(point.value))values[i]=point.value;
    }
    return {name:p.title||"Pine "+(indexNum+1),color:normalizePineColor(p.color||""),
      width:Math.max(1,Math.min(4,Math.floor(p.linewidth??2))),values};
  });
  // Third-party Pine may classify indicator plotshapes as SELL. These are annotations,
  // not simulated broker orders. Only expose strategy-engine order signals.
  const orderSignals=result.executionResult?.strategy?.signals;
  const auditSignals=(Array.isArray(orderSignals)?orderSignals:[]).flatMap(s=>
    Number.isFinite(s.timestamp)&&["BUY","SELL","CLOSE"].includes(s.type)?
      [{time:s.timestamp,type:s.type,reason:String(s.reason||"").slice(0,70),price:s.price}]:[]);
  const signals=auditSignals.slice(-1500);
  if(Array.isArray(orderSignals)&&auditSignals.length!==orderSignals.length)warnings.push("Sebagian fill runtime tidak valid; audit tidak lengkap.");
  const raw=result.strategyMetrics;
  const fullTrades=raw?.closedTrades;
  const auditTrades=Array.isArray(fullTrades)?fullTrades.map(t=>({direction:t.direction,entryTime:t.entryTime,exitTime:t.exitTime,entryPrice:t.entryPrice,exitPrice:t.exitPrice,qty:t.qty,profit:t.profit})) as import("../strategy/hfm-backtest").AuditTrade[]:undefined;
  const metrics=raw?{
    netProfit:Number(raw.netProfit),winRate:Number(raw.winRate)*100,
    profitFactor:Number(raw.profitFactor),maxDrawdown:Number(raw.maxDrawdown),
    totalTrades:Number(raw.totalTrades)
  }:undefined;
  const drawings=normalizePineDrawings({
    boxes:result.boxes,
    labels:result.labels,
    lines:result.lines,
    closedTrades:result.strategyMetrics?.closedTrades
  },bars.map(b=>b.time));
  const additionalLabels=normalizePinePlotshapeLabels(result.executionResult?.plotshapes,
    bars.map(b=>({time:b.time,high:b.high,low:b.low})));
  const existingLabels=new Set(drawings.labels.map(d=>d.at+"|"+d.text));
  for(const label of additionalLabels){
    const key=label.at+"|"+label.text;
    if(!existingLabels.has(key)){drawings.labels.push(label);existingLabels.add(key)}
  }
  return {
    name:result.strategyName||"Pine",
    plots,signals,auditSignals,auditTrades,strategyMetrics:metrics,observations:bars.length,drawings,warnings,
    caveat:"Pine OHLC simulator (research only). Same-close market orders supported; one net position, absolute TP/SL, approximate intrabar path. TradingView parity and costs not guaranteed; 5,000-bar limit."
  };
}
