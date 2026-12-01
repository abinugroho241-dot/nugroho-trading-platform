import type { AssetClass,Interval,MarketQuery,HistoricalSeries } from "./types";
import { getAlphaVantageHistory } from "./alpha-vantage.ts";
import { getTwelveHistory } from "./twelve-data.ts";
import { intervals } from "./catalog.ts";
export function parseMarketQuery(asset:string|null,raw:string|null,interval:string|null,exchange:string|null=null,provider:string|null=null):MarketQuery{
  let symbol=raw?.trim().toUpperCase()??"",kind=asset as AssetClass,tf=(interval??"1d") as Interval;let mic=exchange?.trim().toUpperCase()||undefined;
  if(!intervals.includes(tf))throw Error("UNSUPPORTED_INTERVAL");
  if(symbol==="XAUUSD"||symbol==="XAU/USD"){kind="commodity";symbol="XAU/USD"}
  if(kind==="forex"&&/^[A-Z]{6}$/.test(symbol))symbol=symbol.slice(0,3)+"/"+symbol.slice(3);
  if(kind==="stock"&&symbol.endsWith(".JK")){symbol=symbol.slice(0,-3);mic="XIDX"}
  if(kind==="stock"){if(!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol)||mic&&!/^[A-Z0-9]{4}$/.test(mic))throw Error("INVALID_SYMBOL")}
  else if(kind==="forex"){if(!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol)||symbol.slice(0,3)===symbol.slice(4))throw Error("INVALID_SYMBOL");mic=undefined}
  else if(kind==="commodity"){if(symbol!=="XAU/USD")throw Error("INVALID_SYMBOL");mic=undefined}
  else throw Error("INVALID_ASSET");
  if(provider!==null&&provider!=="alpha-vantage"&&provider!=="twelve-data")throw Error("INVALID_PROVIDER");
  const needsTwelve=kind==="commodity"||Boolean(mic)||!["1d","1w","1mo"].includes(tf);
  if(needsTwelve&&provider==="alpha-vantage")throw Error("PROVIDER_NOT_SUPPORTED_FOR_QUERY");
  return {asset:kind,symbol,interval:tf,exchange:mic,provider:needsTwelve||provider==="twelve-data"?"twelve-data":"alpha-vantage"};
}
export async function fetchMarket(q:MarketQuery,keys:{alpha?:string;twelve?:string}):Promise<HistoricalSeries>{
  if(q.provider==="twelve-data"){
    if(!keys.twelve)throw Error("TWELVE_DATA_KEY_MISSING");
    return getTwelveHistory(q,keys.twelve);
  }
  if(!keys.alpha)throw Error("ALPHA_VANTAGE_KEY_MISSING");
  return getAlphaVantageHistory(q,keys.alpha);
}
