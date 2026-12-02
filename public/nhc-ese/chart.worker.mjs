import {MODEL,createEngine} from "./engine.mjs";
// Native ESE calculation for the original NTP chart. No Pine interpreter, no order execution.
self.onmessage=({data})=>{try{
 const {candles}=data;
 if(!Array.isArray(candles)||candles.length<1||candles.length>600000)throw Error("DATA_RANGE");
 const first=Date.parse(candles[0].date)/60000,last=Date.parse(candles.at(-1).date)/60000;
 const engine=createEngine(MODEL,{start:first+1,end:last+1,lot:.01,capital:1000,currency:"USD",rate:16000,spread:.32});
 const hours=new Set();
 for(const c of candles){const m=Date.parse(c.date)/60000;engine.step(m,c.open,c.high,c.low,c.close);hours.add(Math.floor(m/60))}
 const r=engine.result();
 const trade=t=>({entryTime:t.entryTime,exitTime:t.exitTime,side:t.side,entry:t.entry,sl:t.sl,tp:t.tp,pnl:t.pnl,score:t.score});
 self.postMessage({ok:true,bars:r.bars,hourBuckets:hours.size,first,last,trades:r.trades.map(trade),open:r.open?trade({...r.open,exitTime:last+1}):null,wr:r.wr,pf:Number.isFinite(r.pf)?r.pf:null,pnl:r.pnl,dd:r.dd});
}catch(e){self.postMessage({ok:false,error:String(e.message||e)})}};
