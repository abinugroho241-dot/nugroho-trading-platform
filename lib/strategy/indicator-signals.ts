import type {Candle} from "../market/types";
import {sma,ema,indicator,type Values} from "../indicators/engine.ts";

export type IndicatorRule =
  "SMA_CROSS"|"EMA_CROSS"|"RSI_REVERSAL"|"MACD_CROSS"|"BB_REVERSION"|"SUPERTREND_FLIP";
export const indicatorRules:readonly {id:IndicatorRule;idLabel:string;enLabel:string;description:string}[]=[
  {id:"SMA_CROSS",idLabel:"Persilangan SMA",enLabel:"SMA crossover",description:"SMA cepat melintasi SMA lambat"},
  {id:"EMA_CROSS",idLabel:"Persilangan EMA",enLabel:"EMA crossover",description:"EMA cepat melintasi EMA lambat"},
  {id:"RSI_REVERSAL",idLabel:"Pembalikan RSI",enLabel:"RSI reversal",description:"RSI naik melewati 30 atau turun melewati 70"},
  {id:"MACD_CROSS",idLabel:"Persilangan MACD",enLabel:"MACD crossover",description:"Garis MACD melintasi garis signal"},
  {id:"BB_REVERSION",idLabel:"Reversi Bollinger",enLabel:"Bollinger mean reversion",description:"Harga melintasi batas bawah/atas Bollinger"},
  {id:"SUPERTREND_FLIP",idLabel:"Perubahan Supertrend",enLabel:"Supertrend reversal",description:"Penutupan berpindah melewati garis Supertrend"}
];

export function indicatorSignals(c:Candle[],rule:IndicatorRule,fast:number,slow:number,period:number):Int8Array {
  if(!indicatorRules.some(x=>x.id===rule)||!Number.isInteger(fast)||fast<2||fast>200||
    !Number.isInteger(slow)||slow<=fast||slow>200||
    !Number.isInteger(period)||period<2||period>200)throw Error("INVALID_INDICATOR_PARAMETERS");
  const signal=new Int8Array(c.length);
  if(c.length<4)return signal;
  const closes=c.map(v=>v.close);
  const cross=(a:Values,b:Values)=>{
    for(let i=1;i<c.length;i++){
      const aa=a[i],bb=b[i],pa=a[i-1],pb=b[i-1];
      if(aa===null||bb===null||pa===null||pb===null)continue;
      if(pa<=pb&&aa>bb)signal[i]=1;
      else if(pa>=pb&&aa<bb)signal[i]=-1;
    }
  };
  if(rule==="SMA_CROSS"||rule==="EMA_CROSS"){
    const ma=rule==="SMA_CROSS"?sma:ema;
    cross(ma(closes,fast),ma(closes,slow));
  }else if(rule==="RSI_REVERSAL"){
    const rsi=indicator("RSI",c,period).lines.RSI;
    for(let i=1;i<c.length;i++){
      if(rsi[i]===null||rsi[i-1]===null)continue;
      if(rsi[i-1]!<=30&&rsi[i]!>30)signal[i]=1;
      else if(rsi[i-1]!>=70&&rsi[i]!<70)signal[i]=-1;
    }
  }else if(rule==="MACD_CROSS"){
    const x=indicator("MACD",c,period).lines;
    cross(x.MACD,x.Signal);
  }else if(rule==="BB_REVERSION"){
    const x=indicator("BB",c,period).lines;
    for(let i=1;i<c.length;i++){
      const lower=x.Lower[i],upper=x.Upper[i],prevLow=x.Lower[i-1],prevUp=x.Upper[i-1];
      if(lower===null||upper===null||prevLow===null||prevUp===null)continue;
      if(c[i-1].close>=prevLow&&c[i].close<lower)signal[i]=1;
      else if(c[i-1].close<=prevUp&&c[i].close>upper)signal[i]=-1;
    }
  }else{
    const st=indicator("SUPERTREND",c,period).lines.Supertrend;
    for(let i=1;i<c.length;i++){
      const prev=st[i-1],now=st[i];
      if(prev===null||now===null)continue;
      if(c[i-1].close<=prev&&c[i].close>now)signal[i]=1;
      else if(c[i-1].close>=prev&&c[i].close<now)signal[i]=-1;
    }
  }
  return signal;
}
