import type {Candle,HistoricalSeries} from "./types";

const DB="ntp-research-history-v1", STORE="days";
function database():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    if(typeof indexedDB==="undefined")return reject(Error("INDEXEDDB_UNAVAILABLE"));
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE)};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error??Error("INDEXEDDB_OPEN_FAILED"));
  });
}
export async function readResearchDay(key:string):Promise<Candle[]|null>{
  const db=await database();
  try{return await new Promise<Candle[]|null>((resolve,reject)=>{
    const t=db.transaction(STORE,"readonly"),req=t.objectStore(STORE).get(key);
    req.onsuccess=()=>resolve(Array.isArray(req.result)?req.result:null);
    req.onerror=()=>reject(req.error??Error("CACHE_READ_FAILED"));
  })}finally{db.close()}
}
export async function writeResearchDay(key:string,candles:Candle[]):Promise<void>{
  const db=await database();
  try{return await new Promise<void>((resolve,reject)=>{
    const t=db.transaction(STORE,"readwrite");
    t.oncomplete=()=>resolve();
    t.onerror=()=>reject(t.error??Error("CACHE_WRITE_FAILED"));
    t.objectStore(STORE).put(candles,key);
  })}finally{db.close()}
}

const WORKSPACE_SERIES_KEY="__workspace_series_v2";
export async function readWorkspaceSeries():Promise<HistoricalSeries|null>{
 const db=await database();
 try{return await new Promise((resolve,reject)=>{
  const req=db.transaction(STORE,"readonly").objectStore(STORE).get(WORKSPACE_SERIES_KEY);
  req.onsuccess=()=>{const s=req.result;resolve(s&&Array.isArray(s.candles)&&typeof s.symbol==="string"?s:null)};
  req.onerror=()=>reject(req.error);
 })}finally{db.close()}
}
export async function writeWorkspaceSeries(series:HistoricalSeries):Promise<void>{
 const db=await database();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,"readwrite");
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  tx.objectStore(STORE).put(series,WORKSPACE_SERIES_KEY);
 })}finally{db.close()}
}
