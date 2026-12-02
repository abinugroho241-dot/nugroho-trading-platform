import type {Candle,HistoricalSeries} from "./types";
export const LIVE_WINDOW=10000;
export const ANNUAL_CAPACITY=600000;
export type Identity=Pick<HistoricalSeries,"provider"|"asset"|"symbol"|"interval"|"exchange"|"archiveId">;
export type DayStats={day:string;count:number;first:string;last:string};
export function historyKey(s:Identity,first?:string,last?:string):string{
 const dataset=s.provider==="sepaulresearch-ccby4"?first?.slice(0,4)??"unknown":
  s.provider==="user-import"?s.archiveId??("legacy:"+first+":"+last):"provider-history";
 return JSON.stringify([s.provider,s.asset,s.symbol.toUpperCase(),s.exchange??"",s.interval,dataset]);
}
export function splitHistoryDays(candles:Candle[]):Map<string,Candle[]>{
 const groups=new Map<string,Candle[]>();
 let prior=-Infinity;
 for(const c of candles){
  const ms=Date.parse(c.date);
  if(!Number.isFinite(ms)||ms<=prior)throw Error("HISTORY_NOT_STRICTLY_ORDERED");
  if(![c.open,c.high,c.low,c.close].every(v=>Number.isFinite(v)&&v>0)||c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close))throw Error("INVALID_HISTORY_OHLC");
  if(c.volume!==null&&(!Number.isFinite(c.volume)||c.volume<0))throw Error("INVALID_HISTORY_VOLUME");
  prior=ms;
  const day=new Date(ms).toISOString().slice(0,10);
  const bucket=groups.get(day);if(bucket)bucket.push(c);else groups.set(day,[c]);
 }
 return groups;
}
export function mergeHistoryDay(previous:Candle[],incoming:Candle[],immutable=false):Candle[]{
 const map=new Map(previous.map(c=>[c.date,c]));
 for(const c of incoming){
  const old=map.get(c.date);
  if(immutable&&old&&(old.open!==c.open||old.high!==c.high||old.low!==c.low||old.close!==c.close||old.volume!==c.volume))throw Error("HISTORICAL_SOURCE_CONFLICT "+c.date);
  map.set(c.date,c);
 }
 return [...map.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
}
export function summarizeDays(days:DayStats[]){
 const sorted=[...days].sort((a,b)=>a.day.localeCompare(b.day));
 return {days:sorted,count:sorted.reduce((sum,d)=>sum+d.count,0),first:sorted[0]?.first??"",last:sorted.at(-1)?.last??""};
}
