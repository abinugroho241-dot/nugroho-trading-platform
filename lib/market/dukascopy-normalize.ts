import type { Candle } from "./types";

export type DukascopyOHLC = {timestamp:number;open:number;high:number;low:number;close:number;volume?:number};
export function normalizeDukascopy(data: readonly DukascopyOHLC[], from:string, to:string): Candle[] {
  const start=Date.parse(from),end=Date.parse(to);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error("INVALID_RESEARCH_RANGE");
  if(!Array.isArray(data))throw Error("INVALID_PROVIDER_RESPONSE");
  const map=new Map<number,Candle>();
  for (const row of data) {
    if (!row || !Number.isFinite(row.timestamp) || row.timestamp<start || row.timestamp>=end) continue;
    const {open,high,low,close}=row;
    if (![open,high,low,close].every(n=>Number.isFinite(n)&&n>0)||
      high<Math.max(open,close)||low>Math.min(open,close)||high<low) throw Error("INVALID_CANDLE");
    if(row.timestamp % 60000 !==0)throw Error("INVALID_CANDLE_TIMESTAMP");
    const candle={date:new Date(row.timestamp).toISOString(),open,high,low,close,volume:null};
    const previous=map.get(row.timestamp);
    if(previous && (previous.open!==open||previous.high!==high||previous.low!==low||previous.close!==close))
      throw Error("CONFLICTING_PROVIDER_CANDLES");
    map.set(row.timestamp,candle);
  }
  return [...map.entries()].sort((a,b)=>a[0]-b[0]).map(entry=>entry[1]);
}
