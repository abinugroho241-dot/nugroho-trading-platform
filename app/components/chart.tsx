"use client";
import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {createChart,createSeriesMarkers,CandlestickSeries,LineSeries,BarSeries,AreaSeries,HistogramSeries,
  ColorType,type Time,type UTCTimestamp,type Logical,type IChartApi} from "lightweight-charts";
import type {Candle} from "../../lib/market/types";
import type {Values} from "../../lib/indicators/engine";
import {validateTradeBox,type TradeBox} from "../../lib/chart/trade-box";
import {formatChartTimestamp,type ChartTimezone,type InterfaceLanguage} from "../../lib/chart/time";
import {candleCountdown} from "../../lib/chart/candle-countdown";
import type {RuntimePineSignal} from "../../lib/indicators/pine-runtime-adapter";
import type {PineDrawings} from "../../lib/indicators/pine-visuals";
import {layoutPineDrawings,type PinePixelLayout} from "../../lib/chart/pine-visual-layout";
import type {Interval} from "../../lib/market/types";
export type Trace={name:string;values:Values;color?:string;width?:number};
const EMPTY_PINE_SIGNALS:RuntimePineSignal[]=[];
const EMPTY_PINE_DRAWINGS:PineDrawings={boxes:[],lines:[],labels:[],trades:[]};
const EMPTY_PINE_PIXELS:PinePixelLayout={boxes:[],lines:[],labels:[],trades:[]};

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
  interval?:Interval;liveTickTime?:string;liveStatus?:string;liveTickAgeMs?:number;
  pineSignals?:RuntimePineSignal[];pineDrawings?:PineDrawings;layoutKey?:string;
};
export default function Chart({
  candles,traces,kind="candles",dark=true,volume=false,oscillator=false,live,
  tradeBox,onPickPrice,pickPriceEnabled=false,onTradePriceChange,timezone="Asia/Jakarta",language="id",
  interval="1min",liveTickTime,liveStatus,liveTickAgeMs,pineSignals=EMPTY_PINE_SIGNALS,pineDrawings=EMPTY_PINE_DRAWINGS,layoutKey
}:ChartProps){
 const container=useRef<HTMLDivElement>(null),frame=useRef<HTMLDivElement>(null),update=useRef<((c:Candle)=>void)|null>(null);
 const [fullscreen,setFullscreen]=useState(false),[hoverTime,setHoverTime]=useState<string|null>(null);
 const [nowMs,setNowMs]=useState(0),[priceY,setPriceY]=useState<number|null>(null);
 const tickStatus=liveStatus==="LIVE_INDICATIVE"||liveStatus==="POLLING_INDICATIVE";
 const countdown=candleCountdown(live?.date,interval,nowMs,liveTickTime,tickStatus);
 const zoneLabel=timezone==="Asia/Jakarta"?"WIB":timezone==="UTC"?"UTC":"New York";
 const clockText=nowMs>0?new Intl.DateTimeFormat("en-GB",{timeZone:timezone,hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(nowMs):"--:--:--";
 const currentPrice=live?.close??candles.at(-1)?.close;
 const priceText=currentPrice===undefined?"—":currentPrice.toLocaleString(language==="id"?"id-ID":"en-US",{minimumFractionDigits:2,maximumFractionDigits:5});
 const timerText=countdown.status==="ACTIVE"||countdown.status==="EXPIRED"?countdown.text:countdown.status==="STALE"?(language==="id"?"TERTUNDA":"STALE"):"--:--";
 const quoteDirection=live?live.close>=live.open?"up":"down":"neutral";
 useEffect(()=>{
   setNowMs(Date.now());
   const clock=window.setInterval(()=>setNowMs(Date.now()),1000);
   return ()=>window.clearInterval(clock);
 },[]);
 const chartHeight=oscillator?205:fullscreen?Math.max(360,(typeof window!=="undefined"?window.innerHeight:850)-70):Math.max(500,Math.min(760,(typeof window!=="undefined"?window.innerHeight:850)-300));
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
 const [pinePixels,setPinePixels]=useState<PinePixelLayout>(EMPTY_PINE_PIXELS);
 const drawingRef=useRef(pineDrawings);
 useEffect(()=>{drawingRef.current=pineDrawings;recomputeRef.current()},[pineDrawings]);
 const [pickPreview,setPickPreview]=useState<{top:number;price:number}|null>(null);
 const pickMode=pickPriceEnabled&&!oscillator;
 useEffect(()=>{if(!pickMode)setPickPreview(null)},[pickMode]);
 useEffect(()=>{tradeRef.current=tradeBox;recomputeRef.current()},[tradeBox]);
 useEffect(()=>{pickRef.current=onPickPrice;enabledRef.current=pickPriceEnabled;changeRef.current=onTradePriceChange},[onPickPrice,pickPriceEnabled,onTradePriceChange]);
 useEffect(()=>{
  if(!container.current)return;
  const background=dark?"#0c121b":"#ffffff",fg=dark?"#a9b9cc":"#26324a",grid=dark?"#1b2531":"#e6edf5";
  const chart=createChart(container.current,{autoSize:true,height:chartHeight,
    layout:{background:{type:ColorType.Solid,color:background},textColor:fg,fontSize:13,attributionLogo:true},
    grid:{vertLines:{color:grid},horzLines:{color:grid}},
    crosshair:{mode:0},rightPriceScale:{borderColor:grid,minimumWidth:oscillator?64:112},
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
   if(kind==="candles"){const s=chart.addSeries(CandlestickSeries,{upColor:"#24c6a0",downColor:"#ef6675",borderVisible:false,wickUpColor:"#24c6a0",wickDownColor:"#ef6675"});
     s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y);
     if(pineSignals.length){
       const validTimes=new Set(candles.map(bar=>chartTime(bar.date)));
       const markers=pineSignals.filter(signal=>validTimes.has(signal.time as UTCTimestamp))
         .slice(-350).sort((a,b)=>a.time-b.time)
         .map(signal=>({
           time:signal.time as UTCTimestamp,
           position:signal.type==="BUY"||signal.type==="CLOSE"&&signal.reason==="SELL EXIT"?"belowBar" as const:"aboveBar" as const,
           shape:signal.type==="BUY"||signal.type==="CLOSE"&&signal.reason==="SELL EXIT"?"arrowUp" as const:"arrowDown" as const,
           color:signal.type==="BUY"?"#22c55e":signal.type==="SELL"?"#ef4444":"#a855f7",
           text:signal.reason.slice(0,18),size:1
         }));
       if(markers.length)createSeriesMarkers(s,markers);
     }
   }
   else if(kind==="bar"){const s=chart.addSeries(BarSeries,{upColor:"#24c6a0",downColor:"#ef6675"});s.setData(candles.map(ohlc));update.current=c=>s.update(ohlc(c));toY=p=>s.priceToCoordinate(p);fromY=y=>s.coordinateToPrice(y)}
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
    const activeDrawings=drawingRef.current;
    const containsDrawings=activeDrawings.boxes.length||activeDrawings.lines.length||
      activeDrawings.labels.length||activeDrawings.trades.length;
    if(!oscillator&&toYRef.current&&container.current&&containsDrawings){
      const yCoord=toYRef.current;
      const offset=container.current.offsetTop;
      const timeCoord=(time:number)=>chart.timeScale().timeToCoordinate(time as UTCTimestamp);
      const priceCoord=(price:number)=>{
        const coordinate=yCoord(price);
        return coordinate===null?null:coordinate+offset;
      };
      setPinePixels(layoutPineDrawings(activeDrawings,timeCoord,priceCoord,
        index=>chart.timeScale().logicalToCoordinate(index as Logical)));
    }else setPinePixels(EMPTY_PINE_PIXELS);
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
  const cancel=()=>{draggingRef.current=null};
  window.addEventListener("pointermove",move);
  window.addEventListener("pointerup",end);
  window.addEventListener("pointercancel",cancel);
  window.addEventListener("blur",end);
  chart.subscribeCrosshairMove(param=>{
    if(oscillator)return;
    const text=param.time?formatChartTimestamp(param.time,timezone,language,"full"):null;
    setHoverTime(prev=>prev===text?prev:text);
    if(!enabledRef.current||!param.point||!fromYRef.current||!container.current)return;
    const price=fromYRef.current(param.point.y);
    if(price===null||!Number.isFinite(price)||price<=0)return;
    const next={top:Math.round(container.current.offsetTop+param.point.y),
      price:Math.round(price*100000)/100000};
    setPickPreview(old=>old&&old.top===next.top&&old.price===next.price?old:next);
  });
  chart.timeScale().fitContent();
  if(candles.length>120)chart.timeScale().setVisibleLogicalRange({
    from:candles.length-120,to:candles.length-1+5
  });
  const storeKey=layoutKey&&!oscillator?"ntp-chart-range-v1:"+layoutKey:null;
  if(storeKey&&candles.length)try{
    const v=JSON.parse(localStorage.getItem(storeKey)||"null");
    if(v&&Number.isFinite(v.from)&&Number.isFinite(v.to)&&v.to>v.from&&v.to-v.from<100000)
      chart.timeScale().setVisibleLogicalRange({from:candles.length-1+v.from,to:candles.length-1+v.to});
  }catch{}
  const saveRange=()=>{
    if(!storeKey||!candles.length)return;
    const r=chart.timeScale().getVisibleLogicalRange();
    if(r)try{localStorage.setItem(storeKey,JSON.stringify({from:r.from-(candles.length-1),to:r.to-(candles.length-1)}))}catch{}
  };
  chart.timeScale().subscribeVisibleLogicalRangeChange(saveRange);
  recompute();
  return()=>{
    observer.disconnect();chart.timeScale().unsubscribeVisibleLogicalRangeChange(saveRange);chart.timeScale().unsubscribeVisibleLogicalRangeChange(recompute);
    window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",end);
    window.removeEventListener("pointercancel",cancel);window.removeEventListener("blur",end);
    draggingRef.current=null;
    recomputeRef.current=()=>{};chartRef.current=null;toYRef.current=null;fromYRef.current=null;update.current=null;chart.remove();
  };
 },[candles,traces,kind,dark,volume,oscillator,timezone,language,chartHeight,pineSignals,layoutKey]);
 useLayoutEffect(()=>{
   if(live&&update.current&&(!candles.length||Date.parse(live.date)>=Date.parse(candles.at(-1)!.date))){
     update.current(live);
   }
   if(live&&toYRef.current&&container.current&&!oscillator){
     const y=toYRef.current(live.close);
     setPriceY(y===null?null:container.current.offsetTop+y);
   }else setPriceY(null);
   if(tradeRef.current?.enabled)recomputeRef.current();
 },[live,candles,traces,kind,dark,volume,oscillator]);
 useEffect(()=>{
   if(!tickStatus||!live||!container.current||!toYRef.current||oscillator)return;
   const y=toYRef.current(live.close);
   if(y!==null)setPriceY(container.current.offsetTop+y);
 },[tickStatus,live,nowMs,oscillator]);
 const startDrag=(field:"entry"|"takeProfit"|"stopLoss",event:ReactPointerEvent<HTMLDivElement>)=>{
   event.preventDefault();event.stopPropagation();
   if(enabledRef.current)return;
   draggingRef.current=field;
   try{event.currentTarget.setPointerCapture(event.pointerId)}catch{/* window handler fallback */}
 };
  const fmt=(v:number)=>v.toLocaleString("id-ID",{maximumFractionDigits:5});
 const overlay=tradeBox?.enabled&&box&&!oscillator?<>
   <div className="tradeZone reward" style={{left:box.left,top:box.topOffset+Math.min(box.targetY,box.entryY),
     width:box.width,height:Math.abs(box.targetY-box.entryY)}}/>
   <div className="tradeZone risk" style={{left:box.left,top:box.topOffset+Math.min(box.entryY,box.stopY),
     width:box.width,height:Math.abs(box.stopY-box.entryY)}}/>
   <div className="tradeLine target" role="slider" tabIndex={0}
     aria-label="Geser Take Profit" aria-valuenow={tradeBox.takeProfit}
     style={{left:box.left,top:box.topOffset+box.targetY,width:box.width}}
     onPointerDown={e=>startDrag("takeProfit",e)}
     onKeyDown={e=>{
       if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;e.preventDefault();
       changeRef.current?.("takeProfit",tradeBox.takeProfit+(e.key==="ArrowUp"?1:-1)*(e.shiftKey?0.1:0.01))
     }}><span className="tradeDragLabel">↕ TP {fmt(tradeBox.takeProfit)}</span></div>
   <div className="tradeLine entry" role="slider" tabIndex={0}
     aria-label="Geser Entry" aria-valuenow={tradeBox.entry}
     style={{left:box.left,top:box.topOffset+box.entryY,width:box.width}}
     onPointerDown={e=>startDrag("entry",e)}
     onKeyDown={e=>{
       if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;e.preventDefault();
       changeRef.current?.("entry",tradeBox.entry+(e.key==="ArrowUp"?1:-1)*(e.shiftKey?0.1:0.01))
     }}><span className="tradeDragLabel">↕ ENTRY {fmt(tradeBox.entry)} · R:R 1:{box.rr.toFixed(2)}</span></div>
   <div className="tradeLine stop" role="slider" tabIndex={0}
     aria-label="Geser Stop Loss" aria-valuenow={tradeBox.stopLoss}
     style={{left:box.left,top:box.topOffset+box.stopY,width:box.width}}
     onPointerDown={e=>startDrag("stopLoss",e)}
     onKeyDown={e=>{
       if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;e.preventDefault();
       changeRef.current?.("stopLoss",tradeBox.stopLoss+(e.key==="ArrowUp"?1:-1)*(e.shiftKey?0.1:0.01))
     }}><span className="tradeDragLabel">↕ SL {fmt(tradeBox.stopLoss)}</span></div>
  </>:null;
 return <div ref={frame} className={"chartFrame"+(pickPriceEnabled?" picking":"")+(fullscreen?" chartFullscreen":"")}>
   {!oscillator&&<div className="chartMarketReadout" aria-label={language==="id"?"Harga dan waktu grafik":"Chart price and time"}>
      <div className={"chartReadoutValue "+quoteDirection}><small>{tickStatus&&live&&countdown.status!=="STALE"&&countdown.status!=="UNAVAILABLE"?(language==="id"?"HARGA INDIKATIF":"INDICATIVE PRICE"):(language==="id"?"HARGA TERAKHIR":"LAST PRICE")}</small><strong>{priceText}</strong></div>
      <div className="chartReadoutValue"><small>{language==="id"?"JAM":"CLOCK"} · {zoneLabel}</small><strong className="chartClock">{clockText}</strong></div>
      <div className={"chartReadoutValue countdownReadout"+(countdown.status==="ACTIVE"?" running":"")}><small>{language==="id"?"SISA CANDLE":"CANDLE CLOSE"}</small><strong>{timerText}</strong></div>
    </div>}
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
   {!oscillator&&pinePixels.boxes.length===0&&pinePixels.trades.map(trade=><div key={"trade_"+trade.id}
     className={"pineRealizedTrade"+(trade.positive?" positive":" negative")}
     data-pine-trade={trade.id}
     style={{left:trade.left,top:trade.top,width:trade.width,height:trade.height}}
     title={trade.direction.toUpperCase()+" · Realized P/L "+trade.profit.toLocaleString("id-ID")}>
     <span>{trade.positive?"PROFIT":"LOSS"}</span>
   </div>)}
   {!oscillator&&pinePixels.boxes.map(shape=><div key={"pine_box_"+shape.id}
     className="pineScriptBox" data-pine-box={shape.id}
     style={{left:shape.left,top:shape.top,width:shape.width,height:shape.height,
       backgroundColor:shape.background,borderColor:shape.border,borderWidth:shape.borderWidth}}
     title={shape.text||"Pine box"}>{shape.text&&<span>{shape.text}</span>}</div>)}
   {!oscillator&&pinePixels.lines.map(line=><div key={"pine_line_"+line.id}
     className="pineScriptLine" data-pine-line={line.id}
     style={{left:line.left,top:line.top,width:line.width,
       transform:"rotate("+line.angle+"deg)",backgroundColor:line.color,
       height:line.stroke,opacity:line.style.includes("dotted")?.7:1}}/>)}
   {!oscillator&&pinePixels.labels.map(label=>{
     const side=label.text.trim().toUpperCase()==="BUY"?"buy":label.text.trim().toUpperCase()==="SELL"?"sell":null;
     const anchor=label.anchor??(side==="buy"?"below":side==="sell"?"above":undefined);
     return <div key={"pine_label_"+label.id}
       className={"pineScriptLabel"+(side?" pineSignalLabel "+side:"")+(anchor?" pineAnchor"+(anchor==="above"?"Above":"Below"):"")}
       data-pine-label={label.id} data-pine-side={side??undefined}
       style={{left:label.left,top:label.top,backgroundColor:label.background,color:label.color,
         ...(side?{"--pine-signal-color":label.background} as React.CSSProperties:{})}}
       title={side?label.text+" · Sinyal Pine (setup, bukan konfirmasi fill)":label.text}>
       {side&&<i aria-hidden="true" className="pineSignalArrow"/>}{label.text}
     </div>
   })}
   {overlay}
   {pickMode&&pickPreview&&<div className="tradePickPreview" role="status"
     style={{top:Math.max(34,pickPreview.top)}}>⌖ {fmt(pickPreview.price)} · {language==="id"?"Klik untuk pilih":"Click to select"}</div>}
   {!oscillator&&tickStatus&&live&&priceY!==null&&container.current&&priceY>=container.current.offsetTop+30&&priceY<=container.current.offsetTop+container.current.clientHeight-50&&countdown.status!=="UNAVAILABLE"&&
     <div className={"chartLivePricePill"+(live.close>=live.open?" up":" down")}
       style={{top:priceY}} title={
         language==="id"?"Harga indikatif · sisa waktu candle":"Indicative price · candle time left"}>
       <strong>{priceText}</strong>
       {typeof liveTickAgeMs==="number"&&liveTickAgeMs>=1000&&
         <span className="chartTickAge" title={language==="id"?"Usia timestamp saat tick diterima; dapat dipengaruhi jam komputer":"Timestamp age on receipt; device clock affects value"}>
           {language==="id"?"Tick ":"Quote "}{(liveTickAgeMs/1000).toFixed(1)}s
         </span>}
       <span className="chartPillCountdown">{timerText}</span>
     </div>}
 </div>;
}
