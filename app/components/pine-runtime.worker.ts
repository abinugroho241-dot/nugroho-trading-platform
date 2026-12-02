/// <reference lib="webworker" />
import {runPineRuntime} from "../../lib/indicators/pine-runtime-adapter";
import type {Candle} from "../../lib/market/types";
type Run={source:string;inputs:Record<string,number|string|boolean>;candles:Candle[]};
self.onmessage=(event:MessageEvent<Run>)=>{
  try{
    const {source,inputs,candles}=event.data;
    const result=runPineRuntime(source,candles,inputs);
    self.postMessage({ok:true,result});
  }catch(error){
    self.postMessage({ok:false,error:error instanceof Error?error.message.slice(0,1400):"PINE_EXECUTION_FAILED"});
  }
};
