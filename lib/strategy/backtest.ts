import type { Candle } from "../market/types";
import { sma } from "../indicators/engine.ts";
export type Trade = { entryDate:string; exitDate:string; entry:number; exit:number; pnl:number; returnPct:number };
export type Result = { initial:number; final:number; totalReturnPct:number; maxDrawdownPct:number; winRatePct:number|null; profitFactor:number|null; trades:Trade[]; equity:{date:string;value:number}[]; fast:number; slow:number; feeBps:number; slippageBps:number; observations:number; execution:"NEXT_BAR_OPEN"; };
export function backtest(c:Candle[],fast:number,slow:number,initial=10000,feeBps=10,slippageBps=5):Result {
  if(!Number.isInteger(fast)||!Number.isInteger(slow)||fast<2||slow<=fast||slow>200||c.length<slow+2||!Number.isFinite(initial)||initial<=0||!Number.isFinite(feeBps)||feeBps<0||feeBps>1000||!Number.isFinite(slippageBps)||slippageBps<0||slippageBps>1000)throw Error("Invalid parameters or insufficient data");
  const a=sma(c.map(x=>x.close),fast),b=sma(c.map(x=>x.close),slow),fee=feeBps/10000,slip=slippageBps/10000;
  let cash=initial,qty=0,entry=0,entryCost=0,entryDate="",peak=initial,dd=0;
  const trades:Trade[]=[],equity:{date:string;value:number}[]=[];
  for(let i=0;i<c.length;i++){
    if(i>1&&a[i-1]!==null&&b[i-1]!==null&&a[i-2]!==null&&b[i-2]!==null){
      const up=a[i-2]!<=b[i-2]!&&a[i-1]!>b[i-1]!,down=a[i-2]!>=b[i-2]!&&a[i-1]!<b[i-1]!;
      if(up&&qty===0){entry=c[i].open*(1+slip);entryCost=cash;qty=cash/(entry*(1+fee));cash=0;entryDate=c[i].date}
      else if(down&&qty>0){const exit=c[i].open*(1-slip);cash=qty*exit*(1-fee);const pnl=cash-entryCost;trades.push({entryDate,exitDate:c[i].date,entry,exit,pnl,returnPct:pnl/entryCost*100});qty=0}
    }
    // Open positions are marked to market; no fabricated forced fill at final close.
    const value=cash+qty*c[i].close;peak=Math.max(peak,value);dd=Math.max(dd,(peak-value)/peak*100);equity.push({date:c[i].date,value});
  }
  const final=equity.at(-1)!.value, wins=trades.filter(t=>t.pnl>0),loss=trades.filter(t=>t.pnl<0).reduce((s,t)=>s-t.pnl,0),gross=wins.reduce((s,t)=>s+t.pnl,0);
  return {initial,final,totalReturnPct:(final/initial-1)*100,maxDrawdownPct:dd,winRatePct:trades.length?wins.length/trades.length*100:null,profitFactor:loss>0?gross/loss:null,trades,equity,fast,slow,feeBps,slippageBps,observations:c.length,execution:"NEXT_BAR_OPEN"};
}
export function evaluateCandidates(c:Candle[],feeBps=10,slippageBps=5) {
  const split=Math.floor(c.length*.7);const train=c.slice(0,split),test=c.slice(split);const candidates=[[3,8],[5,10],[5,15],[10,20]].filter(([,slow])=>test.length>=slow+2);
  if(candidates.length===0)throw Error("Insufficient independent out-of-sample data");
  const ranked=candidates.map(([fast,slow])=>({fast,slow,train:backtest(train,fast,slow,10000,feeBps,slippageBps)})).sort((a,b)=>b.train.totalReturnPct-a.train.totalReturnPct);
  const best=ranked[0],baseline=ranked.find(x=>x.fast===5&&x.slow===10)??ranked[ranked.length-1];
  return {splitDate:c[split].date,trainObservations:train.length,testObservations:test.length,ranking:ranked.map(({fast,slow,train})=>({fast,slow,trainingReturnPct:train.totalReturnPct})),candidate:backtest(test,best.fast,best.slow,10000,feeBps,slippageBps),baseline:backtest(test,baseline.fast,baseline.slow,10000,feeBps,slippageBps),validation:"HOLDOUT_ONLY" as const,approval:"REQUIRED" as const};
}
