import {runSavedBacktest} from "../../lib/strategy/plot-backtest";
self.onmessage=(event:MessageEvent<Parameters<typeof runSavedBacktest>>)=>{
 try{self.postMessage({ok:true,result:runSavedBacktest(...event.data)})}
 catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Backtest error"})}
};
