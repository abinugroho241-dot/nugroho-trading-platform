"use client";
import {useEffect,useRef} from "react";
import {createChart,CandlestickSeries,LineSeries,BarSeries,AreaSeries,HistogramSeries,ColorType,type Time,type UTCTimestamp} from "lightweight-charts";
import type {Candle} from "../../lib/market/types";
import type {Values} from "../../lib/indicators/engine";
export type Trace={name:string;values:Values};
const chartTime=(date:string):Time=>date.includes("T")?(Date.parse(date)/1000 as UTCTimestamp):date;
const ohlc=(c:Candle)=>({time:chartTime(c.date),open:c.open,high:c.high,low:c.low,close:c.close});
const line=(c:Candle)=>({time:chartTime(c.date),value:c.close});
const colors=["#fbbf24","#38bdf8","#a78bfa","#f472b6","#22d3ee","#f97316","#60a5fa"];
export default function Chart({candles,traces,kind="candles",dark=true,volume=false,oscillator=false,live}:{candles:Candle[];traces:Trace[];kind?:"candles"|"line"|"bar"|"area";dark?:boolean;volume?:boolean;oscillator?:boolean;live?:Candle}){
 const container=useRef<HTMLDivElement>(null),update=useRef<((c:Candle)=>void)|null>(null);
 useEffect(()=>{
  if(!container.current)return;
  const background=dark?"#0c1424":"#ffffff",fg=dark?"#b5c3d8":"#26324a",grid=dark?"#1c2a3d":"#e6edf5";
  const chart=createChart(container.current,{autoSize:true,height:oscillator?205:420,layout:{background:{type:ColorType.Solid,color:background},textColor:fg,attributionLogo:true},grid:{vertLines:{color:grid},horzLines:{color:grid}},crosshair:{mode:0},rightPriceScale:{borderColor:grid},timeScale:{borderColor:grid,timeVisible:candles.some(c=>c.date.includes("T")),secondsVisible:false}});
  if(!oscillator){
   if(kind==="candles"){const s=chart.addSeries(CandlestickSeries,{upColor:"#22c55e",downColor:"#f43f5e",borderVisible:false,wickUpColor:"#22c55e",wickDownColor:"#f43f5e"});s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c))}
   else if(kind==="bar"){const s=chart.addSeries(BarSeries,{upColor:"#22c55e",downColor:"#f43f5e"});s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c))}
   else if(kind==="area"){const s=chart.addSeries(AreaSeries,{lineColor:"#38bdf8",topColor:"rgba(56,189,248,.4)",bottomColor:"rgba(56,189,248,.02)"});s.setData(candles.map(line));update.current=c=>s.update(line(c))}
   else{const s=chart.addSeries(LineSeries,{color:"#38bdf8",lineWidth:2});s.setData(candles.map(line));update.current=c=>s.update(line(c))}
   if(volume&&candles.some(c=>c.volume!==null)){const v=chart.addSeries(HistogramSeries,{priceScaleId:"",priceFormat:{type:"volume"},color:"#64748b"});v.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}});v.setData(candles.flatMap(c=>c.volume===null?[]:[{time:chartTime(c.date),value:c.volume,color:c.close>=c.open?"rgba(34,197,94,.45)":"rgba(244,63,94,.45)"}]))}
  }
  traces.forEach((t,i)=>chart.addSeries(LineSeries,{title:t.name,color:colors[i%colors.length],lineWidth:2,priceLineVisible:false}).setData(t.values.flatMap((v,j)=>v===null||!Number.isFinite(v)||!candles[j]?[]:[{time:chartTime(candles[j].date),value:v}])));
  chart.timeScale().fitContent();return ()=>{update.current=null;chart.remove()};
 },[candles,traces,kind,dark,volume,oscillator]);
 useEffect(()=>{if(live&&update.current&&(!candles.length||Date.parse(live.date)>Date.parse(candles.at(-1)!.date)))update.current(live)},[live,candles,traces,kind,dark,volume,oscillator]);
 return <div className="chartCanvas" ref={container} style={{height:oscillator?205:420}}/>;
}
