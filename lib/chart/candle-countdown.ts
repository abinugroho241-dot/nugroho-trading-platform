import type {Interval} from "../market/types";
const secondsByInterval:Partial<Record<Interval,number>>={
  "1min":60,"5min":300,"15min":900,"30min":1800,"45min":2700,
  "1h":3600,"2h":7200,"4h":14400,"8h":28800,"1d":86400
};
export type CandleCountdown={status:"ACTIVE"|"EXPIRED"|"STALE"|"UNAVAILABLE";text:string;seconds:number|null};
export function candleCountdown(
  candleStart:string|undefined,
  interval:Interval,
  nowMs:number,
  lastTickTime:string|undefined,
  isConnected:boolean
):CandleCountdown{
  const blank=(status:CandleCountdown["status"]):CandleCountdown=>({status,text:"--:--",seconds:null});
  const step=secondsByInterval[interval];
  if(!isConnected||!step||!candleStart||!lastTickTime||!Number.isFinite(nowMs))return blank("UNAVAILABLE");
  const opened=Date.parse(candleStart),tick=Date.parse(lastTickTime);
  if(!Number.isFinite(opened)||!Number.isFinite(tick))return blank("UNAVAILABLE");
  if(nowMs-tick>30000||tick-nowMs>5000)return blank("STALE");
  const remaining=Math.max(0,Math.ceil((opened+step*1000-nowMs)/1000));
  if(remaining===0)return {status:"EXPIRED",text:"00:00",seconds:0};
  if(nowMs<opened-5000)return blank("UNAVAILABLE");
  return {status:"ACTIVE",text:
    String(Math.floor(remaining/60)).padStart(2,"0")+":"+
    String(remaining%60).padStart(2,"0"),seconds:remaining};
}
