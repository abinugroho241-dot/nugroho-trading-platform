import type {Candle} from "./types";
import {LIVE_WINDOW} from "./history-store-core.ts";
/** Merge provider-confirmed bars only. Do not promote incomplete local quote buckets. */
export function mergeConfirmedHistory(previous:Candle[],incoming:Candle[],activeDate?:string,limit=LIVE_WINDOW):Candle[]{
 const map=new Map(previous.map(c=>[c.date,c]));
 for(const c of incoming){
  if(activeDate&&Date.parse(c.date)>=Date.parse(activeDate))continue;
  map.set(c.date,c);
 }
 const result=[...map.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(-limit);
 if(result.length===previous.length&&result.every((c,i)=>{const p=previous[i];return c.date===p.date&&c.open===p.open&&c.high===p.high&&c.low===p.low&&c.close===p.close&&c.volume===p.volume}))return previous;
 return result;
}
