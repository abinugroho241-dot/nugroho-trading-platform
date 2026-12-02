// NTP 5.3 server monitor core — same-provider closed M1, frozen ESE.
import {advance,emptyState,rowsFromSeries} from "../../public/nhc-ese/live-engine.mjs";
export function cloudStep(previous,series,now,provider){
 if(!["biquote","hfm-mt5","dukascopy-bid","oanda-practice-mid"].includes(provider))throw Error("UNSUPPORTED_PROVIDER");
 const state=previous??{provider,engine:emptyState(),outbox:[],view:null};
 if(state.provider!==provider||series?.provider!==provider)throw Error("FEED_MISMATCH");
 const incoming=rowsFromSeries({...series,provider:"biquote"},now);
 const r=advance(state.engine,incoming,now);
 const known=new Set(state.outbox.map(e=>e.id));
 const outbox=[...state.outbox,...r.view.newEvents.filter(e=>!known.has(e.id)).map(e=>({...e,delivery:"PENDING",attempts:0}))].slice(-500);
 return {...state,engine:r.state,view:r.view,outbox};
}
export function nextPending(state,now){
 return state.outbox.map(e=>{
  if(e.delivery!=="PENDING")return e;
  if(now-e.minute*60000>120000||now-e.minute*60000<0)return {...e,delivery:"EXPIRED"};
  return e;
 });
}
export function formatEmail(e,provider){
 if(!e.fresh||!["BUY","SELL","TP","SL"].includes(e.kind)||!Number.isSafeInteger(e.minute)||e.minute<=0||
 ![e.entry,e.tp,e.sl].every(x=>Number.isFinite(x)&&x>0)||
 !((e.side===1&&e.tp>e.entry&&e.sl<e.entry)||(e.side===-1&&e.tp<e.entry&&e.sl>e.entry))||
 (e.kind==="BUY"&&e.side!==1)||(e.kind==="SELL"&&e.side!==-1)||
 (["TP","SL"].includes(e.kind)&&!Number.isFinite(e.exit)))throw Error("INVALID_NOTICE");
 const time=new Date((e.minute+420)*60000).toISOString().slice(0,16).replace("T"," ")+" WIB";
 return {subject:"[SIMULASI LIVE] NTP | "+e.kind+" XAUUSD M1",text:["NHC Scalping V1.3 ESE",e.kind+" | XAUUSD M1","Waktu: "+time,"Provider: "+provider,"Entry: "+e.entry.toFixed(3),"TP: "+e.tp.toFixed(3),"SL: "+e.sl.toFixed(3),...(e.exit!==undefined?["Exit simulasi: "+e.exit.toFixed(3)]:[]),"Risk / Reward: 1 : 1,5","Lot standar simulasi: 0,01","Bukan order otomatis atau fill broker."].join("\n"),key:"ntp53-"+provider+"-"+e.id};
}
export async function deliverPending(state,now,send,persist){
 state.outbox=nextPending(state,now);await persist(state);
 // Do not dispatch on a blocked, stale or unconfirmed feed.
 if(state.view?.status!=="MONITORING_SIMULATION")return state;
 for(let i=0;i<state.outbox.length;i++){
  const e=state.outbox[i];if(e.delivery!=="PENDING")continue;
  if(Date.now()-e.minute*60000>120000){state.outbox[i]={...e,delivery:"EXPIRED"};await persist(state);continue}
  try{const receipt=await send(formatEmail(e,state.provider));if(!receipt?.id)throw Error("NO_PROVIDER_RECEIPT");state.outbox[i]={...e,delivery:"ACCEPTED",receipt:receipt.id,attempts:e.attempts+1};}
  catch{state.outbox[i]={...e,attempts:e.attempts+1};}
  await persist(state);
 }
 return state;
}
