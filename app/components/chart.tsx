"use client";
import { useEffect,useRef } from "react";
import { createChart,CandlestickSeries,LineSeries,BarSeries,AreaSeries,HistogramSeries,ColorType,type Time,type UTCTimestamp } from "lightweight-charts";
import type { Candle } from "../../lib/market/types";
import type { Values } from "../../lib/indicators/engine";
export type Trace={name:string;values:Values};
const chartTime=(date:string):Time=>date.includes("T")?(Date.parse(date)/1000 as UTCTimestamp):date;
const colors=["#fbbf24","#38bdf8","#a78bfa","#f472b6","#22d3ee","#f97316","#60a5fa"];
export default function Chart({candles,traces,kind="candles",dark=true,volume=false,oscillator=false}: {candles:Candle[];traces:Trace[];kind?:"candles"|"line"|"bar"|"area";dark?:boolean;volume?:boolean;oscillator?:boolean}){
  const container=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!container.current)return;
    const background=dark?"#0c1424":"#ffffff",fg=dark?"#b5c3d8":"#26324a",grid=dark?"#1c2a3d":"#e6edf5";
    const chart=createChart(container.current,{autoSize:true,height:oscillator?205:420,layout:{background:{type:ColorType.Solid,color:background},textColor:fg,attributionLogo:true},grid:{vertLines:{color:grid},horzLines:{color:grid}},crosshair:{mode:0},rightPriceScale:{borderColor:grid},timeScale:{borderColor:grid,timeVisible:candles.some(c=>c.date.includes("T")),secondsVisible:false}});
    if(!oscillator){
      if(kind==="candles"){chart.addSeries(CandlestickSeries,{upColor:"#22c55e",downColor:"#f43f5e",borderVisible:false,wickUpColor:"#22c55e",wickDownColor:"#f43f5e"}).setData(candles.map(c=>({time:chartTime(c.date),open:c.open,high:c.high,low:c.low,close:c.close})))}
      else if(kind==="bar"){chart.addSeries(BarSeries,{upColor:"#22c55e",downColor:"#f43f5e"}).setData(candles.map(c=>({time:chartTime(c.date),open:c.open,high:c.high,low:c.low,close:c.close})))}
      else if(kind==="area"){chart.addSeries(AreaSeries,{lineColor:"#38bdf8",topColor:"rgba(56,189,248,.4)",bottomColor:"rgba(56,189,248,.02)"}).setData(candles.map(c=>({time:chartTime(c.date),value:c.close})))}
      else chart.addSeries(LineSeries,{color:"#38bdf8",lineWidth:2}).setData(candles.map(c=>({time:chartTime(c.date),value:c.close})));
      if(volume&&candles.some(c=>c.volume!==null)){const v=chart.addSeries(HistogramSeries,{priceScaleId:"",priceFormat:{type:"volume"},color:"#64748b"});v.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}});v.setData(candles.flatMap(c=>c.volume===null?[]:[{time:chartTime(c.date),value:c.volume,color:c.close>=c.open?"rgba(34,197,94,.45)":"rgba(244,63,94,.45)"}]))}
    }
    traces.forEach((t,i)=>{chart.addSeries(LineSeries,{title:t.name,color:colors[i%colors.length],lineWidth:2,priceLineVisible:false}).setData(t.values.flatMap((v,j)=>v===null||!Number.isFinite(v)?[]:[{time:chartTime(candles[j].date),value:v}]))});
    chart.timeScale().fitContent();
    return ()=>chart.remove();
  },[candles,traces,kind,dark,volume,oscillator]);
  return <div className="chartCanvas" ref={container} style={{height:oscillator?205:420}}/>;
}
