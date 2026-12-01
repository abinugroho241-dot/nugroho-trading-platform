import type { Candle,Interval } from "./types";
const durations:Partial<Record<Interval,number>>={"1min":60000,"5min":300000,"15min":900000,"30min":1800000,"1h":3600000,"4h":14400000,"1d":86400000};
export function liveBar(previous:Candle|undefined,tick:unknown,symbol:string,interval:Interval,lastClosed?:Candle):{candle:Candle;stamp:string}|null{
  if(!tick||typeof tick!=="object")return null;const t=tick as Record<string,unknown>,duration=durations[interval];
  if(!duration||typeof t.symbol!=="string"||t.symbol.toUpperCase()!==symbol.replace("/","").toUpperCase()||typeof t.mid!=="number"||!Number.isFinite(t.mid)||t.mid<=0||typeof t.timestamp!=="string"||!/(Z|[+-]\d{2}:\d{2})$/i.test(t.timestamp))return null;
  const stamp=Date.parse(t.timestamp);if(!Number.isFinite(stamp))return null;
  const price=t.mid;const bucket=new Date(Math.floor(stamp/duration)*duration);const date=interval==="1d"?bucket.toISOString().slice(0,10):bucket.toISOString();
  // The final downloaded candle can already represent the actively forming minute.
  // Accept ticks for that same minute and merge their OHLC instead of freezing until the next bar.
  if(lastClosed&&Date.parse(date)<Date.parse(lastClosed.date))return null;
  if(previous&&Date.parse(date)<Date.parse(previous.date))return null;
  const base=previous&&Date.parse(date)===Date.parse(previous.date)
    ?previous:lastClosed&&Date.parse(date)===Date.parse(lastClosed.date)?lastClosed:undefined;
  const candle=base
    ?{...base,high:Math.max(base.high,price),low:Math.min(base.low,price),close:price}
    :{date,open:price,high:price,low:price,close:price,volume:null};
  return {candle,stamp:new Date(stamp).toISOString()};
}
