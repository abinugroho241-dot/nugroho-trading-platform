import type { Candle,MarketQuery,HistoricalSeries,Interval } from "./types";
const native:Partial<Record<Interval,string>>={"1min":"1m","5min":"5m","15min":"15m","30min":"30m","1h":"1h","4h":"4h","1d":"1d"};
export function supportsBiquote(q:Pick<MarketQuery,"asset"|"interval">){return (q.asset==="forex"||q.asset==="commodity")&&Boolean(native[q.interval]);}
type Obj=Record<string,unknown>;
function record(x:unknown):Obj{if(!x||typeof x!=="object"||Array.isArray(x))throw Error("INVALID_PROVIDER_RESPONSE");return x as Obj;}
function numeric(x:unknown):number{if(typeof x!=="number"||!Number.isFinite(x))throw Error("INVALID_CANDLE");return x;}
export function normalizeBiquote(raw:unknown,q:MarketQuery):HistoricalSeries {
  if(!supportsBiquote(q))throw Error("UNSUPPORTED_INTERVAL");
  const root=record(raw),symbol=q.symbol.replace("/","");
  if(typeof root.symbol!=="string"||root.symbol.toUpperCase()!==symbol)throw Error("PROVIDER_SYMBOL_MISMATCH");
  if(root.interval!==native[q.interval])throw Error("PROVIDER_INTERVAL_MISMATCH");
  if(!Array.isArray(root.bars))throw Error("INVALID_PROVIDER_RESPONSE");
  const seen=new Set<string>();
  let currentCandle:Candle|undefined;
  const candles:Candle[]=root.bars.flatMap(rawBar=>{
    const bar=record(rawBar);
    if(typeof bar.openTime!=="string"||!/(Z|[+-]\d{2}:\d{2})$/i.test(bar.openTime))throw Error("INVALID_DATE");
    const d=new Date(bar.openTime);if(!Number.isFinite(d.valueOf()))throw Error("INVALID_DATE");
    const date=q.interval==="1d"?d.toISOString().slice(0,10):d.toISOString();
    if(seen.has(date))throw Error("INVALID_DATE");seen.add(date);
    const open=numeric(bar.open),high=numeric(bar.high),low=numeric(bar.low),close=numeric(bar.close);
    if(low<=0||high<Math.max(open,close,low)||low>Math.min(open,close))throw Error("INVALID_CANDLE");
    const candle={date,open,high,low,close,volume:null};
    if(bar.isOpen===true){if(!currentCandle||date>currentCandle.date)currentCandle=candle;return []}
    return [candle];
  }).sort((a,b)=>a.date.localeCompare(b.date));
  if(!candles.length)throw Error("EMPTY_SERIES");
  return {provider:"biquote",asset:q.asset,symbol:q.symbol,interval:q.interval,dataType:q.interval==="1d"?"END_OF_DAY":"HISTORICAL_INTRADAY",candles,timezone:"UTC",indicative:true,currentCandle};
}
export async function getBiquoteHistory(q:MarketQuery,fetcher:typeof fetch=fetch):Promise<HistoricalSeries>{
  if(!supportsBiquote(q))throw Error("UNSUPPORTED_INTERVAL");
  const symbol=q.symbol.replace("/","");if(!/^[A-Z]{6}$/.test(symbol))throw Error("INVALID_SYMBOL");
  const params=new URLSearchParams({interval:native[q.interval]!,limit:"500"});
  const res=await fetcher("https://biquote.io/api/"+symbol+"/ohlc?"+params,{cache:"no-store",signal:AbortSignal.timeout(12000),headers:{accept:"application/json"}});
  if(res.status===429)throw Error("PROVIDER_LIMIT");if(res.status===404||res.status===400)throw Error("PROVIDER_REJECTED");if(!res.ok)throw Error("PROVIDER_UNAVAILABLE");
  return normalizeBiquote(await res.json(),q);
}
