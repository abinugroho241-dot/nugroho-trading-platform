import type { Candle } from "../market/types";
export type Values = (number|null)[];
export type IndicatorId = "SMA"|"EMA"|"RSI"|"MACD"|"BB"|"ATR"|"STOCH"|"ADX"|"ICHIMOKU"|"VWAP"|"SUPERTREND"|"DONCHIAN"|"OBV"|"CCI"|"WILLIAMS"|"SAR";
export type IndicatorResult = { id: IndicatorId; overlay: boolean; lines: Record<string,Values> };
export const registry = [
  ["SMA","Simple Moving Average"],["EMA","Exponential Moving Average"],["RSI","Relative Strength Index"],["MACD","MACD"],["BB","Bollinger Bands"],["ATR","Average True Range"],["STOCH","Stochastic"],["ADX","Average Directional Index"],["ICHIMOKU","Ichimoku (unshifted)"],["VWAP","Anchored VWAP"],["SUPERTREND","Supertrend"],["DONCHIAN","Donchian Channel"],["OBV","On-Balance Volume"],["CCI","Commodity Channel Index"],["WILLIAMS","Williams %R"],["SAR","Parabolic SAR"]
] as const;
function windowed(values: Values,n:number,fn:(v:number[])=>number): Values {
  return values.map((_,i)=>{if(i<n-1)return null;const w=values.slice(i-n+1,i+1);return w.some(x=>x===null)?null:fn(w as number[])});
}
const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;
export function sma(v:Values,n:number):Values{
 if(!Number.isInteger(n)||n<1)throw Error("Invalid SMA period");
 let sum=0,missing=0;
 return v.map((x,i)=>{if(x===null)missing++;else sum+=x;if(i>=n){const old=v[i-n];if(old===null)missing--;else sum-=old}return i>=n-1&&!missing?sum/n:null});
}
export function smooth(v:Values,n:number,alpha:number):Values {
  let state:number|null=null;let seed:number[]=[];
  return v.map(x=>{if(x===null){state=null;seed=[];return null}if(state===null){seed.push(x);if(seed.length<n)return null;state=mean(seed)}else state=alpha*x+(1-alpha)*state;return state});
}
export const ema=(v:Values,n:number)=>smooth(v,n,2/(n+1));
const wilder=(v:Values,n:number)=>smooth(v,n,1/n);
const combine=(a:Values,b:Values,fn:(x:number,y:number)=>number):Values=>a.map((x,i)=>x===null||b[i]===null?null:fn(x,b[i]!));
export function indicator(id:IndicatorId,c:Candle[],n=14):IndicatorResult {
  if(!Number.isInteger(n)||n<2||n>200)throw Error("Period must be 2–200");
  const close=c.map(x=>x.close), high=c.map(x=>x.high), low=c.map(x=>x.low);
  const tr=c.map((x,i)=>i===0?x.high-x.low:Math.max(x.high-x.low,Math.abs(x.high-c[i-1].close),Math.abs(x.low-c[i-1].close)));
  const atr=wilder(tr,n);
  const max=(v:Values,p:number)=>windowed(v,p,w=>Math.max(...w));
  const min=(v:Values,p:number)=>windowed(v,p,w=>Math.min(...w));
  const midpoint=(p:number)=>combine(max(high,p),min(low,p),(h,l)=>(h+l)/2);
  const result=(overlay:boolean,lines:Record<string,Values>):IndicatorResult=>({id,overlay,lines});
  switch(id){
    case "SMA":return result(true,{SMA:sma(close,n)});
    case "EMA":return result(true,{EMA:ema(close,n)});
    case "RSI":{
      const d=close.map((x,i)=>i===0?null:x-close[i-1]);
      const g=wilder(d.map(x=>x===null?null:Math.max(x,0)),n),l=wilder(d.map(x=>x===null?null:Math.max(-x,0)),n);
      return result(false,{RSI:combine(g,l,(a,b)=>b===0?(a===0?50:100):100-100/(1+a/b))});
    }
    case "MACD":{const m=combine(ema(close,12),ema(close,26),(a,b)=>a-b);const signal=ema(m,9);return result(false,{MACD:m,Signal:signal,Histogram:combine(m,signal,(a,b)=>a-b)});}
    case "BB":{const middle=sma(close,n),sd=windowed(close,n,w=>{const m=mean(w);return Math.sqrt(mean(w.map(x=>(x-m)**2)))});return result(true,{Middle:middle,Upper:combine(middle,sd,(a,b)=>a+2*b),Lower:combine(middle,sd,(a,b)=>a-2*b)});}
    case "ATR":return result(false,{ATR:atr});
    case "STOCH":{const h=max(high,n),l=min(low,n);const k=close.map((x,i)=>h[i]===null||l[i]===null?null:h[i]===l[i]?50:100*(x-l[i]!)/(h[i]!-l[i]!));return result(false,{K:k,D:sma(k,3)});}
    case "ADX":{const plus=c.map((x,i)=>i?Math.max(0,x.high-c[i-1].high)>Math.max(0,c[i-1].low-x.low)?Math.max(0,x.high-c[i-1].high):0:0);const minus=c.map((x,i)=>i?Math.max(0,c[i-1].low-x.low)>Math.max(0,x.high-c[i-1].high)?Math.max(0,c[i-1].low-x.low):0:0);const p=combine(wilder(plus,n),atr,(a,b)=>b===0?0:100*a/b),m=combine(wilder(minus,n),atr,(a,b)=>b===0?0:100*a/b);return result(false,{ADX:wilder(combine(p,m,(a,b)=>a+b===0?0:100*Math.abs(a-b)/(a+b)),n),PlusDI:p,MinusDI:m});}
    case "ICHIMOKU":{const conversion=midpoint(9),base=midpoint(26);return result(true,{Conversion:conversion,Base:base,SpanAUnshifted:combine(conversion,base,(a,b)=>(a+b)/2),SpanBUnshifted:midpoint(52)});}
    case "VWAP":{let pv=0,v=0;return result(true,{AnchoredVWAP:c.map(x=>{if(x.volume===null)return null;pv+=(x.high+x.low+x.close)/3*x.volume;v+=x.volume;return v>0?pv/v:null})});}
    case "DONCHIAN":{const h=max(high,n),l=min(low,n);return result(true,{Upper:h,Lower:l,Middle:combine(h,l,(a,b)=>(a+b)/2)});}
    case "OBV":{let value=0;return result(false,{OBV:c.map((x,i)=>{if(x.volume===null)return null;if(i)value+=Math.sign(x.close-c[i-1].close)*x.volume;return value})});}
    case "CCI":{const tp=c.map(x=>(x.high+x.low+x.close)/3),avg=sma(tp,n),md=windowed(tp,n,w=>{const m=mean(w);return mean(w.map(x=>Math.abs(x-m)))});return result(false,{CCI:tp.map((x,i)=>avg[i]===null||md[i]===null?null:md[i]===0?0:(x-avg[i]!)/(0.015*md[i]!))});}
    case "WILLIAMS":{const h=max(high,n),l=min(low,n);return result(false,{WilliamsR:close.map((x,i)=>h[i]===null||l[i]===null?null:h[i]===l[i]?-50:-100*(h[i]!-x)/(h[i]!-l[i]!))});}
    case "SUPERTREND":{let u:number|null=null,l:number|null=null,up=true;const st=c.map((x,i)=>{if(atr[i]===null)return null;const mid=(x.high+x.low)/2,bu=mid+3*atr[i]!,bl=mid-3*atr[i]!;const prevU=u,prevL=l;u=prevU===null||bu<prevU||(i>0&&c[i-1].close>prevU)?bu:prevU;l=prevL===null||bl>prevL||(i>0&&c[i-1].close<prevL)?bl:prevL;if(up&&x.close<l)up=false;else if(!up&&x.close>u)up=true;return up?l:u});return result(true,{Supertrend:st});}
    case "SAR":{let up=true,sar=0,ep=0,af=.02;return result(true,{SAR:c.map((x,i)=>{if(i===0){sar=x.low;ep=x.high;return null}if(i===1){up=x.close>=c[0].close;sar=up?Math.min(c[0].low,x.low):Math.max(c[0].high,x.high);ep=up?Math.max(c[0].high,x.high):Math.min(c[0].low,x.low);return sar}sar+=af*(ep-sar);if(up){sar=Math.min(sar,c[i-1].low,c[i-2].low);if(x.low<sar){up=false;sar=ep;ep=x.low;af=.02}else if(x.high>ep){ep=x.high;af=Math.min(.2,af+.02)}}else{sar=Math.max(sar,c[i-1].high,c[i-2].high);if(x.high>sar){up=true;sar=ep;ep=x.high;af=.02}else if(x.low<ep){ep=x.low;af=Math.min(.2,af+.02)}}return sar})});}
  }
}
