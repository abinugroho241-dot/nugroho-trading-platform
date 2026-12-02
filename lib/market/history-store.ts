import type {Candle,HistoricalSeries} from "./types";
import {historyKey,splitHistoryDays,mergeHistoryDay,summarizeDays,LIVE_WINDOW,ANNUAL_CAPACITY,type DayStats} from "./history-store-core.ts";
const DB="ntp-history-v4",DAYS="days",CATALOG="catalog",STATE="state";
type Meta=Omit<HistoricalSeries,"candles"|"currentCandle"|"offline">;
export type HistoryManifest={key:string;meta:Meta;days:DayStats[];count:number;first:string;last:string;updated:string};
type Day={key:string;day:string;bars:Candle[]};
type Last={key:string;offline:boolean};
function openDb():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==="undefined"){reject(Error("INDEXEDDB_UNAVAILABLE"));return}
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>{
   const db=req.result;
   if(!db.objectStoreNames.contains(DAYS))db.createObjectStore(DAYS,{keyPath:["key","day"]});
   if(!db.objectStoreNames.contains(CATALOG))db.createObjectStore(CATALOG,{keyPath:"key"});
   if(!db.objectStoreNames.contains(STATE))db.createObjectStore(STATE);
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error??Error("HISTORY_DB_OPEN_FAILED"));
  req.onblocked=()=>reject(Error("HISTORY_DB_BLOCKED"));
 });
}
function request<T>(r:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error("HISTORY_DB_REQUEST_FAILED"))})}
function finished(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error("HISTORY_DB_ABORTED"));tx.onerror=()=>reject(tx.error??Error("HISTORY_DB_WRITE_FAILED"))})}
export async function saveHistory(s:HistoricalSeries):Promise<HistoryManifest>{
 if(!s.candles.length)throw Error("EMPTY_HISTORY");
 const key=historyKey(s,s.candles[0].date,s.candles.at(-1)!.date);
 const grouped=splitHistoryDays(s.candles);
 const {candles:_,currentCandle:__,offline:___,...meta}=s;
 const db=await openDb();
 try{
  const tx=db.transaction([DAYS,CATALOG,STATE],"readwrite"),done=finished(tx);
  const dayStore=tx.objectStore(DAYS),catalog=tx.objectStore(CATALOG);
  // Queue all requests before awaiting so the IndexedDB transaction stays active.
  const priorPromise=request(catalog.get(key)) as Promise<HistoryManifest|undefined>;
  const oldDays=Promise.all([...grouped.keys()].map(day=>request(dayStore.get([key,day])) as Promise<Day|undefined>));
  let manifest:HistoryManifest;
  try{
   const [prior,old]=await Promise.all([priorPromise,oldDays]);
   const stats=new Map((prior?.days??[]).map(d=>[d.day,d]));
   let i=0;
   for(const [day,incoming] of grouped){
    const bars=mergeHistoryDay(old[i++]?.bars??[],incoming,s.provider==="user-import"||s.provider==="sepaulresearch-ccby4");
    dayStore.put({key,day,bars});
    stats.set(day,{day,count:bars.length,first:bars[0].date,last:bars.at(-1)!.date});
   }
   manifest={key,meta,...summarizeDays([...stats.values()]),updated:new Date().toISOString()};
   catalog.put(manifest);tx.objectStore(STATE).put({key,offline:s.offline===true},"last");
  }catch(error){try{tx.abort()}catch{}await done.catch(()=>{});throw error}
  await done;
  return manifest!;
 }finally{db.close()}
}
export async function listHistory():Promise<HistoryManifest[]>{
 const db=await openDb();
 try{return (await request(db.transaction(CATALOG,"readonly").objectStore(CATALOG).getAll()) as HistoryManifest[]).sort((a,b)=>b.updated.localeCompare(a.updated))}
 finally{db.close()}
}
export async function loadHistory(key:string,mode:"recent"|"archive"="archive"):Promise<HistoricalSeries|null>{
 const db=await openDb();
 try{
  const m=await request(db.transaction(CATALOG,"readonly").objectStore(CATALOG).get(key)) as HistoryManifest|undefined;
  if(!m)return null;
  if(mode==="archive"&&m.count>ANNUAL_CAPACITY)throw Error("Arsip melebihi 600.000 candle; perlu pemilihan rentang sebelum memuat.");
  let selected=m.days;
  if(mode==="recent"){
   let count=0,i=selected.length;
   while(i>0&&count<LIVE_WINDOW){count+=selected[--i].count}
   selected=selected.slice(i);
  }
  const store=db.transaction(DAYS,"readonly").objectStore(DAYS);
  const chunks=await Promise.all(selected.map(d=>request(store.get([key,d.day])) as Promise<Day|undefined>));
  if(chunks.some((d,i)=>!d||d.bars.length!==selected[i].count))throw Error("HISTORY_STORAGE_INCOMPLETE");
  const candles=chunks.flatMap(d=>d!.bars);
  if(mode==="archive"&&candles.length!==m.count)throw Error("HISTORY_COUNT_MISMATCH");
  return {...m.meta,candles:mode==="recent"?candles.slice(-LIVE_WINDOW):candles,offline:mode==="archive"};
 }finally{db.close()}
}
export async function loadLastHistory():Promise<HistoricalSeries|null>{
 const db=await openDb();let last:Last|undefined;let m:HistoryManifest|undefined;
 try{
  last=await request(db.transaction(STATE,"readonly").objectStore(STATE).get("last"));
  if(last)m=await request(db.transaction(CATALOG,"readonly").objectStore(CATALOG).get(last.key));
 }finally{db.close()}
 if(!last||!m)return null;
 return loadHistory(last.key,m.meta.provider==="biquote"&&!last.offline?"recent":"archive");
}
