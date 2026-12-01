"use client";
import type {Candle} from "../market/types";
import type {RuntimePineResult} from "./pine-runtime-adapter";

export function executePineWorker(
  source:string,candles:Candle[],inputs:Record<string,number|boolean|string>
):Promise<RuntimePineResult>{
  if(candles.length<10) return Promise.reject(Error("Muat minimal 10 candle untuk Pine."));
  if(source.length>200000) return Promise.reject(Error("PINE_SOURCE_LIMIT"));
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL("../../app/components/pine-runtime.worker.ts",import.meta.url));
    let done=false;
    const finish=(error?:Error,result?:RuntimePineResult)=>{
      if(done)return;
      done=true;clearTimeout(timeout);worker.terminate();
      if(error)reject(error);else if(result)resolve(result);
      else reject(Error("PINE_RUNTIME_EMPTY"));
    };
    const timeout=window.setTimeout(()=>finish(Error("PINE_TIMEOUT_15_SECONDS")),15000);
    worker.onmessage=event=>{
      const e=event.data;
      if(e.ok&&e.result)finish(undefined,e.result);
      else finish(Error(e.error||"PINE_RUNTIME_FAILED"));
    };
    worker.onerror=()=>finish(Error("PINE_WORKER_FAILED"));
    worker.postMessage({source,candles:candles.slice(-5000),inputs});
  });
}
