"use client";
import {useEffect,useRef,useState} from "react";
import {createChart,createSeriesMarkers,CandlestickSeries,LineSeries,BarSeries,AreaSeries,HistogramSeries,
  ColorType,type Time,type UTCTimestamp,type IChartApi} from "lightweight-charts";
import type {Candle} from "../../lib/market/types";
import type {Values} from "../../lib/indicators/engine";
import {validateTradeBox,type TradeBox} from "../../lib/chart/trade-box";
import {formatChartTimestamp,type ChartTimezone,type InterfaceLanguage} from "../../lib/chart/time";
import {candleCountdown} from "../../lib/chart/candle-countdown";
import type {RuntimePineSignal} from "../../lib/indicators/pine-runtime-adapter";
import type {Interval} from "../../lib/market/types";
export type Trace={name:string;values:Values;color?:string;width?:number};
const EMPTY_PINE_SIGNALS:RuntimePineSignal[]=[];

const chartTime=(date:string):Time=>date.includes("T")?(Date.parse(date)/1000 as UTCTimestamp):date;
const ohlc=(c:Candle)=>({time:chartTime(c.date),open:c.open,high:c.high,low:c.low,close:c.close});
const line=(c:Candle)=>({time:chartTime(c.date),value:c.close});
const colors=["#fbbf24","#38bdf8","#a78bfa","#f472b6","#22d3ee","#f97316","#60a5fa"];
type BoxPixels={left:number;width:number;entryY:number;targetY:number;stopY:number;topOffset:number;rr:number};
type ChartProps={
  candles:Candle[];traces:Trace[];kind?:"candles"|"line"|"bar"|"area";
  dark?:boolean;volume?:boolean;oscillator?:boolean;live?:Candle;
  tradeBox?:TradeBox|null;onPickPrice?:(price:number)=>void;pickPriceEnabled?:boolean;
  onTradePriceChange?:(field:"entry"|"takeProfit"|"stopLoss",price:number)=>void;
  timezone?:ChartTimezone;language?:InterfaceLanguage;
  interval?:Interval;liveTickTime?:string;liveStatus?:string;
  pineSignals?:RuntimePineSignal[];
};
export default function Chart({
  candles,traces,kind="candles",dark=true,volume=false,oscillator=false,live,
  tradeBox,onPickPrice,pickPriceEnabled=false,onTradePriceChange,timezone="Asia/Jakarta",language="id",
  interval="1min",liveTickTime,liveStatus,pineSignals=EMPTY_PINE_SIGNALS
}:ChartProps){
 const container=useRef<HTMLDivElement>(null),frame=useRef<HTMLDivElement>(null),update=useRef<((c:Candle)=>void)|null>(null);
 const [fullscreen,setFullscreen]=useState(false),[hoverTime,setHoverTime]=useState<string|null>(null);
 const [nowMs,setNowMs]=useState(0),[priceY,setPriceY]=useState<number|null>(null);
 const tickStatus=liveStatus==="LIVE_INDICATIVE"||liveStatus==="POLLING_INDICATIVE";
 const countdown=candleCountdown(live?.date,interval,nowMs,liveTickTime,tickStatus);
 useEffect(()=>{
   setNowMs(Date.now());
   const clock=window.setInterval(()=>setNowMs(Date.now()),1000);
   return ()=>window.clearInterval(clock);
 },[]);
 const chartHeight=oscillator?205:fullscreen?Math.max(360,(typeof window!=="undefined"?window.innerHeight:850)-70):440;
 useEffect(()=>{
   const callback=()=>setFullscreen(document.fullscreenElement===frame.current);
   document.addEventListener("fullscreenchange",callback);
   return ()=>document.removeEventListener("fullscreenchange",callback);
 },[]);
 async function toggleFullscreen(){
   if(!frame.current)return;
   try{
     if(document.fullscreenElement===frame.current)await document.exitFullscreen();
     else await frame.current.requestFullscreen();
   }catch{/* browser fullscreen permission may be denied */}
 }
 function zoom(factor:number){
   const scale=chartRef.current?.timeScale(),range=scale?.getVisibleLogicalRange();
   if(!scale||!range)return;
   const mid=(range.from+range.to)/2,half=(range.to-range.from)*factor/2;
   scale.setVisibleLogicalRange({from:mid-half,to:mid+half});
 }
 const chartRef=useRef<IChartApi|null>(null),toYRef=useRef<((price:number)=>number|null)|null>(null);
 const fromYRef=useRef<((coordinate:number)=>number|null)|null>(null);
 const draggingRef=useRef<"entry"|"takeProfit"|"stopLoss"|null>(null);
 const changeRef=useRef(onTradePriceChange);
 const recomputeRef=useRef<()=>void>(()=>{});
 const tradeRef=useRef(tradeBox),pickRef=useRef(onPickPrice),enabledRef=useRef(pickPriceEnabled);
 const [box,setBox]=useState<BoxPixels|null>(null);
 useEffect(()=>{tradeRef.current=tradeBox;recomputeRef.current()},[tradeBox]);
 useEffect(()=>{pickRef.current=onPickPrice;enabledRef.current=pickPriceEnabled;changeRef.current=onTradePriceChange},[onPickPrice,pickPriceEnabled,onTradePriceChange]);
 useEffect(()=>{
  if(!container.current)return;
  const background=dark?"#0c1424":"#ffffff",fg=dark?"#b5c3d8":"#26324a",grid=dark?"#1c2a3d":"#e6edf5";
  const chart=createChart(container.current,{autoSize:true,height:chartHeight,
    layout:{background:{type:ColorType.Solid,color:background},textColor:fg,attributionLogo:true},
    grid:{vertLines:{color:grid},horzLines:{color:grid}},
    crosshair:{mode:0},rightPriceScale:{borderColor:grid},
    localization:{locale:language==="id"?"id-ID":"en-US",
      timeFormatter:(t:Time)=>formatChartTimestamp(t,timezone,language,"full")},
    timeScale:{borderColor:grid,timeVisible:candles.some(c=>c.date.includes("T")),
      secondsVisible:false,barSpacing:8,
      tickMarkFormatter:(t:Time,kind:number)=>formatChartTimestamp(t,timezone,language,kind<=2?"date":"time")}
  });
  chartRef.current=chart;
  let toY:((price:number)=>number|null)|null=null;
  let fromY:((coordinate:number)=>number|null)|null=null;
  if(!oscillator){
   if(kind==="candles"){const s=chart.addSeries(CandlestickSeries,{upColor:"#22c55e",downColor:"#f43f5e",borderVisible:false,wickUpColor:"#22c55e",wickDownColor:"#f43f5e"});
     s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y);
     if(pineSignals.length){
       const validTimes=new Set(candles.map(bar=>chartTime(bar.date)));
       const markers=pineSignals.filter(signal=>validTimes.has(signal.time as UTCTimestamp))
         .slice(-350).sort((a,b)=>a.time-b.time)
         .map(signal=>({
           time:signal.time as UTCTimestamp,
           position:signal.type==="BUY"?"belowBar" as const:"aboveBar" as const,
           shape:signal.type==="BUY"?"arrowUp" as const:signal.type==="SELL"?"arrowDown" as const:"circle" as const,
           color:signal.type==="BUY"?"#34d399":signal.type==="SELL"?"#fb7185":"#fbbf24",
           text:signal.reason.slice(0,18),size:1
         }));
       if(markers.length)createSeriesMarkers(s,markers);
     }
   }
   else if(kind==="bar"){const s=chart.addSeries(BarSeries,{upColor:"#22c55e",downColor:"#f43f5e"});s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y)}
   else if(kind==="area"){const s=chart.addSeries(AreaSeries,{lineColor:"#38bdf8",topColor:"rgba(56,189,248,.4)",bottomColor:"rgba(56,189,248,.02)"});s.setData(candles.map(line));update.current=c=>s.update(line(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y)}
   else{const s=chart.addSeries(LineSeries,{color:"#38bdf8",lineWidth:2});s.setData(candles.map(line));update.current=c=>s.update(line(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y)}
   if(volume&&candles.some(c=>c.volume!==null)){
     const v=chart.addSeries(HistogramSeries,{priceScaleId:"",priceFormat:{type:"volume"},color:"#64748b"});
     v.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}});
     v.setData(candles.flatMap(c=>c.volume===null?[]:[{time:chartTime(c.date),value:c.volume,color:c.close>=c.open?"rgba(34,197,94,.45)":"rgba(244,63,94,.45)"}]));
   }
  }
  toYRef.current=toY;fromYRef.current=fromY;
  for(let i=0;i<traces.length;i++){
    const t=traces[i],width=Math.max(1,Math.min(4,t.width??2)) as 1|2|3|4;
    chart.addSeries(LineSeries,{title:t.name,color:t.color??colors[i%colors.length],
      lineWidth:width,priceLineVisible:false}).setData(t.values.flatMap((v,j)=>
        v===null||!Number.isFinite(v)||!candles[j]?[]:[{time:chartTime(candles[j].date),value:v}]));
  }
  function recompute(){
    const current=tradeRef.current;
    if(!current?.enabled||oscillator||!toYRef.current||!container.current||!candles.length){
      setBox(null);return;
    }
    let rr;
    try{rr=validateTradeBox(current).ratio}catch{setBox(null);return}
    const entryY=toYRef.current(current.entry),targetY=toYRef.current(current.takeProfit),stopY=toYRef.current(current.stopLoss);
    if(entryY===null||targetY===null||stopY===null){setBox(null);return;}
    const width=chart.timeScale().width();
    const lastX=chart.timeScale().timeToCoordinate(chartTime(candles.at(-1)!.date));
    const right=Math.min(width-12,Math.max(150,lastX??width-75));
    const left=Math.max(10,right-Math.max(130,Math.min(240,width*.27)));
    if(right<=left)return;
    setBox({left,width:right-left,entryY,targetY,stopY,topOffset:container.current.offsetTop,rr});
  }
  recomputeRef.current=recompute;
  chart.timeScale().subscribeVisibleLogicalRangeChange(recompute);
  const observer=new ResizeObserver(recompute);
  observer.observe(container.current);
  chart.subscribeClick(param=>{
    if(!enabledRef.current||!pickRef.current||!param.point||!fromYRef.current)return;
    const price=fromYRef.current(param.point.y);
    if(price!==null&&Number.isFinite(price)&&price>0)pickRef.current(price);
  });
  const move=(e:PointerEvent)=>{
    const field=draggingRef.current;
    if(!field||!container.current||!fromYRef.current||!changeRef.current)return;
    const rect=container.current.getBoundingClientRect();
    const price=fromYRef.current(e.clientY-rect.top);
    if(price!==null&&Number.isFinite(price)&&price>0)changeRef.current(field,price);
  };
  const end=()=>{draggingRef.current=null};
  window.addEventListener("pointermove",move);
  window.addEventListener("pointerup",end);
  window.addEventListener("blur",end);
  chart.subscribeCrosshairMove(param=>{
    if(oscillator)return;
    setHoverTime(param.time?formatChartTimestamp(param.time,timezone,language,"full"):null);
  });
  chart.timeScale().fitContent();
  if(candles.length>120)chart.timeScale().setVisibleLogicalRange({
    from:candles.length-120,to:candles.length-1+5
  });
  recompute();
  return()=>{
    observer.disconnect();chart.timeScale().unsubscribeVisibleLogicalRangeChange(recompute);
    window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",end);window.removeEventListener("blur",end);
    draggingRef.current=null;
    recomputeRef.current=()=>{};chartRef.current=null;toYRef.current=null;fromYRef.current=null;update.current=null;chart.remove();
  };
 },[candles,traces,kind,dark,volume,oscillator,timezone,language,chartHeight,pineSignals]);
 useEffect(()=>{
   if(live&&update.current&&(!candles.length||Date.parse(live.date)>=Date.parse(candles.at(-1)!.date))){
     update.current(live);
   }
   if(live&&toYRef.current&&container.current&&!oscillator){
     const y=toYRef.current(live.close);
     setPriceY(y===null?null:container.current.offsetTop+y);
   }else setPriceY(null);
 },[live,candles,traces,kind,dark,volume,oscillator]);
 useEffect(()=>{
   if(!tickStatus||!live||!container.current||!toYRef.current||oscillator)return;
   const y=toYRef.current(live.close);
   if(y!==null)setPriceY(container.current.offsetTop+y);
 },[tickStatus,live,nowMs,oscillator]);
 const fmt=(v:number)=>v.toLocaleString("id-ID",{maximumFractionDigits:5});
 const overlay=tradeBox?.enabled&&box&&!oscillator?<>
   <div className="tradeZone reward" style={{left:box.left,top:box.topOffset+Math.min(box.targetY,box.entryY),
     width:box.width,height:Math.abs(box.targetY-box.entryY)}}/>
   <div className="tradeZone risk" style={{left:box.left,top:box.topOffset+Math.min(box.entryY,box.stopY),
     width:box.width,height:Math.abs(box.stopY-box.entryY)}}/>
   <div className="tradeLine target" style={{left:box.left,top:box.topOffset+box.targetY,width:box.width}} onPointerDown={e=>{e.preventDefault();e.stopPropagation();draggingRef.current="takeProfit"}}>TP {fmt(tradeBox.takeProfit)}</div>
   <div className="tradeLine entry" style={{left:box.left,top:box.topOffset+box.entryY,width:box.width}} onPointerDown={e=>{e.preventDefault();e.stopPropagation();draggingRef.current="entry"}}>ENTRY {fmt(tradeBox.entry)} • R:R 1:{box.rr.toFixed(2)}</div>
   <div className="tradeLine stop" style={{left:box.left,top:box.topOffset+box.stopY,width:box.width}} onPointerDown={e=>{e.preventDefault();e.stopPropagation();draggingRef.current="stopLoss"}}>SL {fmt(tradeBox.stopLoss)}</div>
  </>:null;
 return <div ref={frame} className={"chartFrame"+(pickPriceEnabled?" picking":"")+(fullscreen?" chartFullscreen":"")}>
   {!oscillator&&<div className="chartToolstrip">
     <span className="chartTimeReadout">{hoverTime??formatChartTimestamp(
       live?.date??candles.at(-1)?.date??"",timezone,language,"full"
     )} · {timezone==="Asia/Jakarta"?"WIB":timezone==="UTC"?"UTC":"New York"}</span>
     <div className="chartToolActions">
       <button type="button" onClick={()=>zoom(0.65)} title={language==="id"?"Perbesar":"Zoom in"} aria-label="Zoom in">+</button>
       <button type="button" onClick={()=>zoom(1.5)} title={language==="id"?"Perkecil":"Zoom out"} aria-label="Zoom out">−</button>
       <button type="button" onClick={()=>void toggleFullscreen()} title={fullscreen?"Exit fullscreen":"Fullscreen"}>
         {fullscreen?"↙":"⛶"} <span>{fullscreen?"Exit":"Full"}</span>
       </button>
     </div>
   </div>}
   <div className="chartCanvas" ref={container} style={{height:chartHeight}}/>
   {overlay}
   {!oscillator&&tickStatus&&live&&priceY!==null&&countdown.status!=="UNAVAILABLE"&&
     <div className={"chartLivePricePill"+(live.close>=live.open?" up":" down")}
       style={{top:Math.max(50,priceY)}} title={
         language==="id"?"Harga indikatif · sisa waktu candle":"Indicative price · candle time left"}>
       <strong>{live.close.toLocaleString(language==="id"?"id-ID":"en-US",{minimumFractionDigits:2,maximumFractionDigits:5})}</strong>
       <span>{countdown.status==="ACTIVE"||countdown.status==="EXPIRED"
         ?countdown.text:language==="id"?"TERTUNDA":"STALE"}</span>
     </div>}
 </div>;
}
