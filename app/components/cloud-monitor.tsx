"use client";
import {useEffect,useState} from "react";
import Chart from "./chart";
import ESELivePanel from "./ese-live-panel";
import {useESEDrawings,type ESEView} from "./use-live-ese";
import type {Candle} from "../../lib/market/types";
type CloudStatus={monitorActive:boolean;emailConfigured:boolean;deliveryVerified:boolean;reason:string;provider?:string;heartbeat?:number;view?:ESEView;accepted?:number;candles?:Candle[]};
const empty:ESEView={status:"STARTING",bars:0,h1:0,last:null,processed:null,start:null,position:null,events:[],newEvents:[]};
const NO_CANDLES:Candle[]=[];
export default function CloudMonitor({dark}:{dark:boolean}){
 const [status,setStatus]=useState<CloudStatus|null>(null);
 useEffect(()=>{let alive=true;const load=()=>{void fetch("/api/nhc-ese/email-status",{cache:"no-store",signal:AbortSignal.timeout(7000)}).then(async r=>{if(!r.ok)throw Error("STATUS");const v=await r.json();if(alive)setStatus(v)}).catch(()=>{if(alive)setStatus(null)})};load();const timer=setInterval(load,20000);return()=>{alive=false;clearInterval(timer)}},[]);
 const candles=status?.candles??NO_CANDLES;
 const view=status?.view?{...status.view,status:status.monitorActive?status.view.status:status.reason==="MONITOR_HEARTBEAT_STALE"?"STALE_FEED":status.view.status==="MONITORING_SIMULATION"?"ERROR":status.view.status}:empty;
 const drawings=useESEDrawings(view,candles,candles.length>0);
 return <section className="tradeBoxPanel"><h3>NTP 5.3 · CLOUD CONNECTIVITY</h3><p>Monitor server terpisah dari chart Biquote. Histori dan sinyal hanya ditampilkan pada chart dari sumber yang sama.</p>
 <div className="metrics"><div>Provider<strong>{status?.provider??"NOT CONNECTED"}</strong></div><div>Monitor<strong>{status?.monitorActive?"ACTIVE SIMULATION":"NOT ACTIVE"}</strong></div><div>Email gateway<strong>{status?.emailConfigured?"CONFIGURED":"NOT CONNECTED"}</strong></div><div>API acceptance<strong>{status?.accepted??0}</strong></div></div>
 <p role="status">{status?.reason??"STATUS UNVERIFIED"}</p>
 {status?.view&&<><small>Last confirmed cloud data · {status.provider} · bukan broker fill</small><ESELivePanel view={view} provider={status.provider}/>{candles.length>0&&<Chart candles={candles} traces={[]} dark={dark} pineDrawings={drawings} timezone="Asia/Jakarta" interval="1min"/>}</>}
 <small>Monitor cloud memerlukan host yang selalu aktif dan kredensial terpisah. API acceptance tidak berarti email sudah diterima di inbox.</small></section>;
}
