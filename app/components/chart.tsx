"use client";
import {useEffect,useRef,useState} from "react";
import {createChart,CandlestickSeries,LineSeries,BarSeries,AreaSeries,HistogramSeries,
  ColorType,type Time,type UTCTimestamp,type IChartApi} from "lightweight-charts";
import type {Candle} from "../../lib/market/types";
import type {Values} from "../../lib/indicators/engine";
import {validateTradeBox,type TradeBox} from "../../lib/chart/trade-box";
export type Trace={name:string;values:Values;color?:string;width?:number};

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
};
export default function Chart({
  candles,traces,kind="candles",dark=true,volume=false,oscillator=false,live,
  tradeBox,onPickPrice,pickPriceEnabled=false,onTradePriceChange
}:ChartProps){
 const container=useRef<HTMLDivElement>(null),update=useRef<((c:Candle)=>void)|null>(null);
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
  const chart=createChart(container.current,{autoSize:true,height:oscillator?205:420,
    layout:{background:{type:ColorType.Solid,color:background},textColor:fg,attributionLogo:true},
    grid:{vertLines:{color:grid},horzLines:{color:grid}},
    crosshair:{mode:0},rightPriceScale:{borderColor:grid},
    timeScale:{borderColor:grid,timeVisible:candles.some(c=>c.date.includes("T")),secondsVisible:false}
  });
  chartRef.current=chart;
  let toY:((price:number)=>number|null)|null=null;
  let fromY:((coordinate:number)=>number|null)|null=null;
  if(!oscillator){
   if(kind==="candles"){const s=chart.addSeries(CandlestickSeries,{upColor:"#22c55e",downColor:"#f43f5e",borderVisible:false,wickUpColor:"#22c55e",wickDownColor:"#f43f5e"});s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y)}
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
  chart.timeScale().fitContent();
  recompute();
  return()=>{
    observer.disconnect();chart.timeScale().unsubscribeVisibleLogicalRangeChange(recompute);
    window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",end);window.removeEventListener("blur",end);
    draggingRef.current=null;
    recomputeRef.current=()=>{};chartRef.current=null;toYRef.current=null;fromYRef.current=null;update.current=null;chart.remove();
  };
 },[candles,traces,kind,dark,volume,oscillator]);
 useEffect(()=>{if(live&&update.current&&(!candles.length||Date.parse(live.date)>Date.parse(candles.at(-1)!.date)))update.current(live)},[live,candles,traces,kind,dark,volume,oscillator]);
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
 return <div className={"chartFrame"+(pickPriceEnabled?" picking":"")}>
   <div className="chartCanvas" ref={container} style={{height:oscillator?205:420}}/>
   {overlay}
 </div>;
}
