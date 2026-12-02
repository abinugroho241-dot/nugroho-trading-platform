"use client";
import {useEffect,useRef,useState,useMemo} from "react";
import type {Candle,HistoricalSeries} from "../../lib/market/types";
import type {PineDrawings} from "../../lib/indicators/pine-visuals";
export type ESEPosition={side:1|-1;entryTime:number;entry:number;sl:number;tp:number;score:number;session:number};
export type ESEEvent=ESEPosition&{id:string;kind:"BUY"|"SELL"|"TP"|"SL";minute:number;fresh:boolean;exit?:number};
export type ESEView={status:string;bars:number;h1:number;last:number|null;processed:number|null;start:number|null;position:ESEPosition|null;events:ESEEvent[];newEvents:ESEEvent[];error?:string};
const initial:ESEView={status:"STARTING",bars:0,h1:0,last:null,processed:null,start:null,position:null,events:[],newEvents:[]};
export const eseTime=(m:number)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Jakarta",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(m*60000)+" WIB";
export function useLiveESE(series:HistoricalSeries|null,confirmed:Candle[]){
 const [view,setView]=useState<ESEView>(initial);
 const worker=useRef<Worker|null>(null);
 useEffect(()=>{
  const w=new Worker("/nhc-ese/live-worker.mjs",{type:"module"});worker.current=w;
  w.onmessage=e=>setView(v=>({...v,...e.data}));
  w.onerror=()=>setView(v=>({...v,status:"ERROR",error:"WORKER_FAILED",newEvents:[]}));
  w.postMessage({type:"start"});
  return()=>{w.terminate();worker.current=null};
 },[]);
 useEffect(()=>{
  if(series?.provider==="biquote"&&series.symbol==="XAU/USD"&&series.interval==="1min"&&!series.offline&&confirmed.length)
   worker.current?.postMessage({type:"seed",series:{provider:"biquote",symbol:"XAU/USD",interval:"1min",candles:confirmed}});
 },[series,confirmed]);
 return view;
}
export function useESEDrawings(view:ESEView,candles:Candle[],enabled:boolean):PineDrawings{
 return useMemo(()=>{
  const boxes:PineDrawings["boxes"]=[],labels:PineDrawings["labels"]=[],lines:PineDrawings["lines"]=[];
  if(!enabled||!candles.length)return {boxes,lines,labels,trades:[]};
  const indices=new Map(candles.map((c,i)=>[Date.parse(c.date)/1000,i]));
  const trades=view.events.filter(e=>e.kind==="BUY"||e.kind==="SELL").slice(-40);
  for(const e of trades){
   const from=(e.entryTime-1)*60,index=indices.get(from);
   if(index===undefined)continue;
   const closed=view.events.find(x=>x.entryTime===e.entryTime&&(x.kind==="TP"||x.kind==="SL"));
   const to=closed?(closed.minute-1)*60:Date.parse(candles.at(-1)!.date)/1000;
   if(closed&&!indices.has(to))continue;
   const toIndex=Math.max(index+1,indices.get(to)??candles.length);
   const id=e.entryTime*4;
   for(const [j,price,color,bg,text] of [[0,e.tp,"#24c6a0","rgba(36,198,160,.16)","TP"],[1,e.sl,"#ef6675","rgba(239,102,117,.16)","SL"]] as const){
    boxes.push({id:id+j,from,to,fromIndex:index,toIndex,top:Math.max(e.entry,price),bottom:Math.min(e.entry,price),background:bg,border:color,borderWidth:1,text});
   }
   lines.push({id:id+2,from,to,fromIndex:index,toIndex,startPrice:e.entry,endPrice:e.entry,color:"#5f9eff",width:1,style:"solid"});
   labels.push({id:id+3,at:from,atIndex:index,price:e.entry,text:e.kind,color:e.side===1?"#087561":"#b9364b",textColor:"#fff",style:"label",anchor:e.side===1?"below":"above"});
  }
  return {boxes,lines,labels,trades:[]};
 },[view.events,candles,enabled]);
}
