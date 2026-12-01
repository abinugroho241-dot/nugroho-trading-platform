"use client";
import {useEffect,useState,useRef} from "react";
import {HubConnectionBuilder,LogLevel} from "@microsoft/signalr";
import {liveBar} from "../../lib/market/live";
import type {Candle,HistoricalSeries} from "../../lib/market/types";
export function useLiveMarket(series:HistoricalSeries|null,enabled:boolean){
  const [candle,setCandle]=useState<Candle|undefined>(undefined),[state,setState]=useState("OFF"),[tickTime,setTickTime]=useState<string|undefined>(undefined);
  const last=useRef<Candle|undefined>(undefined),lastTimestamp=useRef(0),lastReceived=useRef(0);
  useEffect(()=>{
    last.current=series?.currentCandle;lastTimestamp.current=0;lastReceived.current=0;setCandle(series?.currentCandle);setTickTime(undefined);
    if(!enabled||series?.provider!=="biquote"){setState("OFF");return;}
    let active=true;const symbol=series.symbol.replace("/",""),closed=series.candles.at(-1);setState("CONNECTING");
    const connection=new HubConnectionBuilder().withUrl("https://biquote.io/hubs/tick").withAutomaticReconnect([0,2000,10000,30000]).configureLogging(LogLevel.None).build();
    const receive=(raw:unknown,mode:string)=>{
      if(!active)return;const timestamp=raw&&typeof raw==="object"?Date.parse(String((raw as Record<string,unknown>).timestamp??"")):NaN;
      if(!Number.isFinite(timestamp)||timestamp<=lastTimestamp.current||Date.now()-timestamp>30000)return;
      const result=liveBar(last.current,raw,series.symbol,series.interval,closed);if(!result)return;
      last.current=result.candle;lastTimestamp.current=timestamp;lastReceived.current=Date.now();setCandle(result.candle);setTickTime(result.stamp);setState(mode);
    };
    connection.on("ReceiveTick",(raw:unknown)=>receive(raw,"LIVE_INDICATIVE"));
    connection.onreconnecting(()=>{if(active)setState("RECONNECTING")});
    connection.onreconnected(async()=>{if(!active)return;try{await connection.invoke("Subscribe",[symbol]);setState("WAITING_FOR_TICKS")}catch{setState("ERROR")}});
    connection.onclose(()=>{if(active)setState("DISCONNECTED")});
    void connection.start().then(async()=>{if(!active){await connection.stop();return}await connection.invoke("Subscribe",[symbol]);if(active)setState("WAITING_FOR_TICKS")}).catch(()=>{if(active)setState("ERROR")});
    let polling=false;
    const timer=setInterval(()=>{
      if(!active)return;
      if(lastReceived.current&&Date.now()-lastReceived.current>30000)setState(s=>["LIVE_INDICATIVE","POLLING_INDICATIVE"].includes(s)?"STALE_OR_CLOSED":s);
      if(connection.state==="Connected"&&lastReceived.current&&Date.now()-lastReceived.current<15000)return;
      if(polling)return;polling=true;
      void fetch("https://biquote.io/api/"+encodeURIComponent(symbol)+"?allowStale=false",{cache:"no-store",signal:AbortSignal.timeout(4000)}).then(async res=>{
        if(!active)return;if(!res.ok){setState("WAITING_FOR_TICKS");return}
        const tick=await res.json();if(tick.stale||tick.marketState==="closed"){setState("STALE_OR_CLOSED");return}receive(tick,"POLLING_INDICATIVE");
      }).catch(()=>{}).finally(()=>{polling=false});
    },5000);
    return()=>{active=false;clearInterval(timer);void connection.stop().catch(()=>{})};
  },[series,enabled]);
  return {candle,state,tickTime};
}
