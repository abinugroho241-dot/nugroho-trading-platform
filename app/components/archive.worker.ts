/// <reference lib="webworker" />
import {parseGoldM1Archive, ARCHIVE_URL} from "../../lib/market/sepaul-archive";
type Request={year:number};
self.onmessage=async(event:MessageEvent<Request>)=>{
  const {year}=event.data;
  try {
    self.postMessage({phase:"progress",message:"Mengunduh arsip XAU/USD M1 berlisensi CC BY 4.0…"});
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),120000);
    let response:Response;
    try{response=await fetch(ARCHIVE_URL,{cache:"no-store",signal:controller.signal})}
    finally{clearTimeout(timeout)}
    if(!response.ok)throw Error("ARCHIVE_HTTP_"+response.status);
    const bytes=new Uint8Array(await response.arrayBuffer());
    self.postMessage({phase:"progress",message:"Arsip diterima ("+(bytes.byteLength/1024/1024).toFixed(1)+" MB). Memvalidasi candle…"});
    const parsed=parseGoldM1Archive(bytes,year,message=>
      self.postMessage({phase:"progress",message}));
    if(parsed.series.candles.length<150000)throw Error("YEAR_DATA_INCOMPLETE");
    self.postMessage({phase:"done",data:parsed});
  } catch(err) {
    self.postMessage({phase:"error",error:err instanceof Error?err.message:"ARCHIVE_UNAVAILABLE"});
  }
};
