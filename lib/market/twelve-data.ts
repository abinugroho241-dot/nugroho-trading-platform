import type { Candle,MarketQuery,HistoricalSeries } from "./types";
type Obj=Record<string,unknown>;
function object(x:unknown):Obj{if(!x||typeof x!=="object"||Array.isArray(x))throw Error("INVALID_PROVIDER_RESPONSE");return x as Obj;}
function num(x:unknown):number{if((typeof x!=="number"&&typeof x!=="string")||(typeof x==="string"&&!x.trim()))throw Error("INVALID_CANDLE");const n=Number(x);if(!Number.isFinite(n))throw Error("INVALID_CANDLE");return n;}
const intraday=(q:MarketQuery)=>!["1d","1w","1mo"].includes(q.interval);
const intervalName=(q:MarketQuery)=>q.interval==="1d"?"1day":q.interval==="1w"?"1week":q.interval==="1mo"?"1month":q.interval;
export function normalizeTwelve(raw:unknown,q:MarketQuery):HistoricalSeries{
  const root=object(raw);
  if(root.status==="error"||typeof root.code==="number"&&root.code>=400){const code=Number(root.code),msg=typeof root.message==="string"?root.message.toLowerCase():"";
    if(code===429||/credit|rate limit|quota/.test(msg))throw Error("PROVIDER_LIMIT");
    if(code===403||/subscription|upgrade|plan|entitlement/.test(msg))throw Error("PROVIDER_ENTITLEMENT_REQUIRED");
    if(code===401)throw Error("PROVIDER_KEY_REJECTED");
    throw Error("PROVIDER_REJECTED");
  }
  const meta=object(root.meta);
  if(typeof meta.symbol!=="string"||meta.symbol.toUpperCase()!==q.symbol)throw Error("PROVIDER_SYMBOL_MISMATCH");
  if(meta.interval!==intervalName(q))throw Error("PROVIDER_INTERVAL_MISMATCH");
  if(q.exchange&&String(meta.mic_code??"").toUpperCase()!==q.exchange)throw Error("PROVIDER_EXCHANGE_MISMATCH");
  if(!Array.isArray(root.values)||!root.values.length)throw Error("EMPTY_SERIES");
  const seen=new Set<string>();
  const candles:Candle[]=root.values.map(x=>{
    const r=object(x),stamp=typeof r.datetime==="string"?r.datetime:"";
    if(intraday(q)&&!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp)||!intraday(q)&&!/^\d{4}-\d{2}-\d{2}$/.test(stamp))throw Error("INVALID_DATE");
    const date=intraday(q)?stamp.replace(" ","T")+"Z":stamp;
    const parsed=new Date(intraday(q)?date:date+"T00:00:00Z");
    if(!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,intraday(q)?19:10)!==date.slice(0,intraday(q)?19:10)||seen.has(date))throw Error("INVALID_DATE");
    seen.add(date);
    const open=num(r.open),high=num(r.high),low=num(r.low),close=num(r.close),volume=q.asset==="stock"&&r.volume!==undefined&&r.volume!==null?num(r.volume):null;
    if(low<=0||high<Math.max(open,close,low)||low>Math.min(open,close)||(volume!==null&&volume<0))throw Error("INVALID_CANDLE");
    return {date,open,high,low,close,volume};
  }).sort((a,b)=>a.date.localeCompare(b.date));
  return {provider:"twelve-data",asset:q.asset,symbol:q.symbol,interval:q.interval,dataType:intraday(q)?"HISTORICAL_INTRADAY":q.interval==="1w"?"HISTORICAL_WEEKLY":q.interval==="1mo"?"HISTORICAL_MONTHLY":"END_OF_DAY",candles,exchange:q.exchange,timezone:intraday(q)?"UTC":typeof meta.exchange_timezone==="string"?meta.exchange_timezone:undefined};
}
export async function getTwelveHistory(q:MarketQuery,key:string,fetcher:typeof fetch=fetch):Promise<HistoricalSeries>{
  const p=new URLSearchParams({symbol:q.symbol,interval:intervalName(q),outputsize:"500",apikey:key,format:"JSON"});
  if(q.exchange)p.set("mic_code",q.exchange);
  if(intraday(q))p.set("timezone","UTC");
  const res=await fetcher("https://api.twelvedata.com/time_series?"+p,{cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(res.status===429)throw Error("PROVIDER_LIMIT");if(res.status===401)throw Error("PROVIDER_KEY_REJECTED");if(res.status===403)throw Error("PROVIDER_ENTITLEMENT_REQUIRED");if(!res.ok)throw Error("PROVIDER_UNAVAILABLE");
  return normalizeTwelve(await res.json(),q);
}
