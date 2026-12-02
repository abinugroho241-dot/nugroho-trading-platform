import {runPineRuntime} from "../../lib/indicators/pine-runtime-adapter";
import {parseReferenceCandles,parseReferenceFills,validateFills,type Fill,type Action} from "../../lib/strategy/signal-validation";
self.onmessage=(event:MessageEvent<{ohlc:string;trades:string;zone:"UTC"|"WIB";source:string;inputs:Record<string,string|number|boolean>;confirmed:boolean}>)=>{
 try{
  const {ohlc,trades,zone,source,inputs,confirmed}=event.data;
  const candles=parseReferenceCandles(ohlc,zone),reference=parseReferenceFills(trades,zone);
  const times=new Set(candles.map(c=>Date.parse(c.date)/1000));
  if(reference.some(f=>!times.has(f.time)))throw Error("Fill referensi di luar timestamp candle. Ekspor rentang chart yang mencakup seluruh fill dan warm-up.");
  if(!/^\s*strategy\s*\(/m.test(source))throw Error("Pilih Pine strategy(), bukan indikator tanpa order.");
  const result=runPineRuntime(source,candles,inputs);
  if(!result.strategyMetrics)throw Error("Runtime tidak mengembalikan hasil strategi");
  const blockers=[...(result.warnings??[])];
  if(!confirmed)blockers.push("Kesamaan skrip, seluruh input, properti broker emulator, dan cakupan CSV belum dikonfirmasi.");
  const actual:Fill[]=[];
  for(const s of result.auditSignals??[]){
   const action:Action|undefined=s.type==="BUY"||s.type==="SELL"?s.type:s.reason==="BUY EXIT"||s.reason==="SELL EXIT"?s.reason:undefined;
   if(!action||typeof s.price!=="number"||!Number.isFinite(s.price)||s.price<=0||!times.has(s.time)){blockers.push("Fill runtime tidak dapat dinormalisasi: "+s.reason);continue}
   actual.push({time:s.time,action,price:s.price});
  }
  if(!result.auditSignals)blockers.push("Audit stream runtime tidak tersedia.");
  self.postMessage({ok:true,report:validateFills(reference,actual,blockers),bars:candles.length,from:candles[0].date,to:candles.at(-1)!.date,name:result.name});
 }catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Validation error"})}
};
