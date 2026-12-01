import {mergeHistoryCSV, type HistoryFile} from "../../lib/market/history-merge";
import type {AssetClass,Interval} from "../../lib/market/types";
type Request={files:HistoryFile[];asset:AssetClass;symbol:string;interval:Interval;exchange?:string};
self.onmessage=(event:MessageEvent<Request>)=>{
  try{
    const {files,...meta}=event.data;
    self.postMessage({ok:true,series:mergeHistoryCSV(files,meta)});
  }catch(e){
    self.postMessage({ok:false,error:e instanceof Error?e.message:"CSV import failed"});
  }
};
