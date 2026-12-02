import type { Candle } from "../market/types";
import {indicatorSignals,indicatorRules,type IndicatorRule} from "./indicator-signals.ts";
export type StrategyConfig={rule:IndicatorRule;direction:"LONG"|"SHORT"|"BOTH";fast:number;slow:number;period:number;allocationPct:number;stopPct:number;targetPct:number;feeBps:number;spreadBps:number;slippageBps:number};
type Direction=1|-1;
type Position={side:Direction;entry:number;entryDate:string;qty:number;fee:number;stop:number;target:number};
export function runAdvanced(c:Candle[],config:StrategyConfig,initial=10000,explicitSignals?:Int8Array){
  const {rule,direction,fast,slow,period,allocationPct,stopPct,targetPct,feeBps,spreadBps,slippageBps}=config;
  const bounded=(v:number,min:number,max:number)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!indicatorRules.some(x=>x.id===rule)||!["LONG","SHORT","BOTH"].includes(direction)||!Number.isInteger(fast)||!Number.isInteger(slow)||fast<2||slow<=fast||slow>200||!Number.isInteger(period)||period<2||period>200||!bounded(allocationPct,1,100)||!bounded(stopPct,0,50)||!bounded(targetPct,0,99)||![feeBps,spreadBps,slippageBps].every(v=>bounded(v,0,1000))||!bounded(initial,1,1e12)||c.length<Math.max(slow,period,35)+2)throw Error("Invalid strategy parameters or insufficient data");
  // Signal at close[i-1] is executed at open[i]; no look-ahead of future bars.
  const signals=explicitSignals??indicatorSignals(c,rule,fast,slow,period);
  if(signals.length!==c.length)throw Error("SIGNAL_LENGTH_MISMATCH");
  const signal=(i:number):Direction|0=>i>=0&&i<signals.length?(signals[i] as Direction|0):0;
  const fee=feeBps/10000,friction=(spreadBps/2+slippageBps)/10000;
  let balance=initial,position:Position|null=null,peak=initial,drawdown=0;
  const trades:{side:"LONG"|"SHORT";entryDate:string;exitDate:string;entry:number;exit:number;quantity:number;pnl:number;reason:string}[]=[],equity:{date:string;value:number}[]=[];
  function close(pos:Position,price:number,date:string,reason:string){const exit=price*(1-pos.side*friction),exitFee=pos.qty*exit*fee,gross=pos.qty*pos.side*(exit-pos.entry);balance+=gross-exitFee;trades.push({side:pos.side===1?"LONG":"SHORT",entryDate:pos.entryDate,exitDate:date,entry:pos.entry,exit,quantity:pos.qty,pnl:gross-pos.fee-exitFee,reason})}
  for(let i=0;i<c.length;i++){
    const bar=c[i],s=signal(i-1);
    if(position&&s!==0&&s!==position.side){close(position,bar.open,bar.date,"OPPOSITE_SIGNAL");position=null;}
    if(!position&&s!==0&&balance>0&&(direction==="BOTH"||direction===(s===1?"LONG":"SHORT"))){
      const entry:number=bar.open*(1+s*friction),qty:number=balance*allocationPct/100/(entry*(1+fee)),entryFee:number=qty*entry*fee;
      balance-=entryFee;position={side:s,entryDate:bar.date,entry,qty,fee:entryFee,stop:stopPct?entry*(1-s*stopPct/100):0,target:targetPct?entry*(1+s*targetPct/100):0};
    }
    if(position){
      const p:Position=position,st:boolean=p.stop>0&&(p.side===1?bar.low<=p.stop:bar.high>=p.stop),tp:boolean=p.target>0&&(p.side===1?bar.high>=p.target:bar.low<=p.target);
      if(st){close(p,p.side===1?Math.min(p.stop,bar.open):Math.max(p.stop,bar.open),bar.date,"STOP_LOSS");position=null;}
      else if(tp){close(p,p.target,bar.date,"TAKE_PROFIT");position=null;}
    }
    const mark=balance+(position?position.qty*position.side*(bar.close-position.entry):0);peak=Math.max(peak,mark);drawdown=Math.max(drawdown,(peak-mark)/peak*100);equity.push({date:bar.date,value:mark});
  }
  const final=equity.at(-1)!.value,wins=trades.filter(t=>t.pnl>0),losses=trades.filter(t=>t.pnl<0),grossWin=wins.reduce((s,t)=>s+t.pnl,0),grossLoss=losses.reduce((s,t)=>s-t.pnl,0);
  return {initial,final,returnPct:(final/initial-1)*100,maxDrawdownPct:drawdown,closedTrades:trades.length,winRatePct:trades.length?100*wins.length/trades.length:null,profitFactor:grossLoss>0?grossWin/grossLoss:null,expectancy:trades.length?trades.reduce((s,t)=>s+t.pnl,0)/trades.length:null,observations:c.length,openPosition:Boolean(position),trades,equity,config,assumptions:"Signals at prior close, next open execution; stop takes priority if both stop/target hit same bar; gap stop at worse opening price; fractional sizes; no leverage; short sale borrow costs not modeled."}
}
