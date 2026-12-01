import {parseHistoryCSV} from "../../lib/market/csv-history";
import type {AssetClass,Interval} from "../../lib/market/types";
type Request={text:string;asset:AssetClass;symbol:string;interval:Interval;exchange?:string};
self.onmessage=(event:MessageEvent<Request>)=>{try{const {text,...meta}=event.data;self.postMessage({ok:true,series:parseHistoryCSV(text,meta)})}catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"CSV import failed"})}};
