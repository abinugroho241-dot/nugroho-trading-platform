"use client";
import {useEffect,useState,useRef} from "react";
import {HubConnectionBuilder,LogLevel} from "@microsoft/signalr";
import {liveBar} from "../../lib/market/live";
import {mergeConfirmedHistory} from "../../lib/market/confirmed-history";
import type {Candle,HistoricalSeries} from "../../lib/market/types";

/**
 * SignalR is the primary low-latency feed.
 * HTTP polling is a bounded fallback, never a promise of exchange-grade real-time quotes.
 */
export function useLiveMarket(series:HistoricalSeries|null,enabled:boolean){
  const [candle,setCandle]=useState<Candle|undefined>(undefined);
  const [confirmed,setConfirmed]=useState<{source:HistoricalSeries;bars:Candle[]}|null>(null);
  const [state,setState]=useState("OFF");
  const [tickTime,setTickTime]=useState<string|undefined>(undefined);
  const [tickAgeAtReceiveMs,setTickAgeAtReceiveMs]=useState<number|undefined>(undefined);
  const last=useRef<Candle|undefined>(undefined),lastTimestamp=useRef(0),lastMid=useRef<number|undefined>(undefined),lastReceived=useRef(0);
  useEffect(()=>{
    const closed=series?.candles.at(-1);
    let confirmedBars=series?.candles??[];
    setConfirmed(series?{source:series,bars:confirmedBars}:null);
    last.current=series?.currentCandle??closed;
    lastTimestamp.current=0;lastMid.current=undefined;lastReceived.current=0;
    setCandle(series?.currentCandle);setTickTime(undefined);setTickAgeAtReceiveMs(undefined);
    if(!enabled||series?.offline||series?.provider!=="biquote"){setState("OFF");return;}
    let active=true,polling=false,nextPoll=0,backoffMs=1000;
    let historyBusy=false,lastHistoryRequest=0;
    const symbol=series.symbol.replace("/","");
    setState("CONNECTING");
    const connection=new HubConnectionBuilder()
      .withUrl("https://biquote.io/hubs/tick")
      .withAutomaticReconnect([0,1500,5000,12000])
      .configureLogging(LogLevel.None).build();
    const transition=(mode:string)=>setState(prev=>prev===mode?prev:mode);
    function syncConfirmed(activeDate:string,now:number){
      if(historyBusy||now-lastHistoryRequest<12000)return;
      if(confirmedBars.at(-1)?.date===activeDate)return;
      // Refresh once the current bucket has advanced beyond the first incomplete bar.
      const duration:Partial<Record<HistoricalSeries["interval"],number>>={"1min":60000,"5min":300000,"15min":900000,"30min":1800000,"1h":3600000,"4h":14400000,"1d":86400000};
      const step=duration[series!.interval];
      if(!step||!confirmedBars.length||Date.parse(activeDate)-Date.parse(confirmedBars.at(-1)!.date)<=step)return;
      historyBusy=true;lastHistoryRequest=now;
      const query=new URLSearchParams({asset:series!.asset,symbol:series!.symbol,interval:series!.interval,provider:"biquote"});
      void fetch("/api/preview/market?"+query,{cache:"no-store",signal:AbortSignal.timeout(15000)})
       .then(async response=>{
        if(!active||!response.ok)return;
        const j=await response.json(),d=j.data as HistoricalSeries|undefined;
        if(!active||!d||d.provider!=="biquote"||d.symbol!==series!.symbol||d.interval!==series!.interval||!Array.isArray(d.candles))return;
        const next=mergeConfirmedHistory(confirmedBars,d.candles,last.current?.date??activeDate);
        if(next!==confirmedBars){confirmedBars=next;setConfirmed({source:series!,bars:next})}
       }).catch(()=>{}).finally(()=>{historyBusy=false});
    }
    const receive=(raw:unknown,mode:"LIVE_INDICATIVE"|"POLLING_INDICATIVE")=>{
      if(!active||!raw||typeof raw!=="object")return;
      const quote=raw as Record<string,unknown>;
      const timestamp=Date.parse(String(quote.timestamp??""));
      const price=typeof quote.mid==="number"?quote.mid:NaN;
      const received=Date.now();
      if(!Number.isFinite(timestamp)||!Number.isFinite(price)||price<=0||
         timestamp<lastTimestamp.current||received-timestamp>30000||timestamp-received>5000)return;
      // Providers can publish several prices with identical second-resolution timestamps.
      // Reject actual duplicates, not changed prices from the same second.
      if(timestamp===lastTimestamp.current&&price===lastMid.current)return;
      const result=liveBar(last.current,raw,series.symbol,series.interval,closed);
      if(!result)return;
      last.current=result.candle;lastTimestamp.current=timestamp;lastMid.current=price;
      lastReceived.current=received;
      // Chart consumes the candle on the next React commit without recreating chart series.
      setCandle(result.candle);
      setTickTime(result.stamp);
      setTickAgeAtReceiveMs(Math.max(0,received-timestamp));
      transition(mode);
      backoffMs=1000;
      syncConfirmed(result.candle.date,received);
    };
    connection.on("ReceiveTick",(raw:unknown)=>receive(raw,"LIVE_INDICATIVE"));
    connection.onreconnecting(()=>{if(active)transition("RECONNECTING")});
    connection.onreconnected(async()=>{
      if(!active)return;
      try{await connection.invoke("Subscribe",[symbol]);transition("WAITING_FOR_TICKS")}
      catch{transition("ERROR")}
    });
    connection.onclose(()=>{if(active)transition("DISCONNECTED")});
    void connection.start().then(async()=>{
      if(!active){await connection.stop();return}
      await connection.invoke("Subscribe",[symbol]);
      if(active&&lastReceived.current===0)transition("WAITING_FOR_TICKS");
    }).catch(()=>{if(active)transition("RECONNECTING")});

    // Polling is a safety net after stream silence, with bounded backoff for provider errors.
    const poll=()=>{
      if(!active)return;
      const now=Date.now();
      if(lastReceived.current&&now-lastReceived.current>30000){
        transition("STALE_OR_CLOSED");
      }
      if(polling||now<nextPoll)return;
      if(lastReceived.current&&now-lastReceived.current<3000)return;
      polling=true;nextPoll=now+backoffMs;
      void fetch("https://biquote.io/api/"+encodeURIComponent(symbol)+"?allowStale=false",{
        cache:"no-store",signal:AbortSignal.timeout(3000)
      }).then(async response=>{
        if(!active)return;
        if(!response.ok){
          if(response.status===429||response.status>=500)backoffMs=Math.min(12000,backoffMs*2);
          transition("WAITING_FOR_TICKS");return;
        }
        const quote=await response.json();
        if(quote?.stale||quote?.marketState==="closed"){
          transition("STALE_OR_CLOSED");return;
        }
        receive(quote,"POLLING_INDICATIVE");
      }).catch(()=>{backoffMs=Math.min(12000,backoffMs*2)})
        .finally(()=>{polling=false});
    };
    // Initial fallback immediately if SignalR negotiation fails, without a fixed five-second wait.
    const timer=window.setInterval(poll,250);
    return()=>{active=false;window.clearInterval(timer);void connection.stop().catch(()=>{})};
  },[series,enabled]);
  return {candle,state,tickTime,tickAgeAtReceiveMs,confirmedCandles:confirmed?.source===series?confirmed.bars:series?.candles};
}
