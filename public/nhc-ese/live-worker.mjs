import {advance,emptyState,rowsFromSeries} from "./live-engine.mjs";
const KEY="xauusd-biquote-m1-v1",LOCK="ntp-ese-live-v1";
let stopped=false,busy=false,timer,seed=[],lastView;
function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open("ntp-ese-monitor",1);r.onupgradeneeded=()=>r.result.createObjectStore("state");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error("STORAGE_UNAVAILABLE"));r.onblocked=()=>reject(Error("STORAGE_BLOCKED"))})}
async function read(db){return new Promise((resolve,reject)=>{const r=db.transaction("state","readonly").objectStore("state").get(KEY);r.onsuccess=()=>resolve(r.result??emptyState());r.onerror=()=>reject(Error("STORAGE_READ_FAILED"))})}
async function write(db,value){return new Promise((resolve,reject)=>{const t=db.transaction("state","readwrite");t.objectStore("state").put(value,KEY);t.oncomplete=()=>resolve();t.onabort=t.onerror=()=>reject(Error("STORAGE_WRITE_FAILED"))})}
const emit=(v)=>{lastView=v;self.postMessage(v)};
async function poll(){
 if(stopped||busy)return;busy=true;
 try{
  if(!self.navigator.locks||!self.indexedDB)throw Error("BROWSER_STORAGE_OR_LOCK_UNAVAILABLE");
  await self.navigator.locks.request(LOCK,{ifAvailable:true},async lock=>{
   if(!lock){emit({...lastView,status:"OTHER_TAB",newEvents:[]});return}
   const db=await openDb();
   try{
    const state=await read(db);
    const r=await fetch("/api/preview/market?asset=commodity&symbol=XAU%2FUSD&interval=1min&provider=biquote",{cache:"no-store",signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error("FEED_HTTP_"+r.status);
    const series=(await r.json()).data,now=Date.now();
    const incoming=rowsFromSeries(series,now);
    // Seed is only same-provider confirmed chart history. REST rows take precedence
    // before initial activation. Do not rewrite a running engine from chart cache.
    const extra=state.start===null?seed.filter(row=>row[0]<Math.floor(now/60000)):[];
    const result=advance(state,[...extra,...incoming],now);
    await write(db,result.state);
    seed=[];
    if(!stopped)emit(result.view);
   }finally{db.close()}
  });
 }catch(e){if(!stopped)emit({...lastView,status:"ERROR",error:String(e.message||e),newEvents:[]})}
 finally{busy=false;if(!stopped)timer=setTimeout(poll,20000)}
}
self.onmessage=e=>{
 if(e.data?.type==="start"){clearTimeout(timer);stopped=false;void poll()}
 else if(e.data?.type==="stop"){stopped=true;clearTimeout(timer)}
 else if(e.data?.type==="seed"){try{seed=rowsFromSeries(e.data.series,Date.now())}catch{/* never seed invalid or foreign history */}}
};
