"use client";
import {useState,useMemo,useEffect,useRef} from "react";
import Chart,{type Trace} from "./chart";
import PineEditor from "./pine-editor";
import SavedBacktest from "./saved-backtest";
import SignalValidation from "./signal-validation";
import {LIBRARY_KEY,readIndicatorLibrary,upsertIndicator,type SavedIndicator} from "../../lib/indicators/saved-library";
import PineSettingsDialog,{type PineStyle,type PineSettingsValue} from "./pine-settings-dialog";
import {compilePineSubset,DEFAULT_PINE} from "../../lib/indicators/pine-subset";
import {executePineWorker} from "../../lib/indicators/pine-worker-client";
import {inspectPineInputs} from "../../lib/indicators/pine-parameters";
import {mergeConfirmedHistory} from "../../lib/market/confirmed-history";
import {historyKey} from "../../lib/market/history-store-core";
import {listHistory,loadHistory,type HistoryManifest} from "../../lib/market/history-store";
import type {RuntimePineResult} from "../../lib/indicators/pine-runtime-adapter";
import TradeBoxControls from "./trade-box-controls";
import {runPineSubset,type PineProgram} from "../../lib/indicators/pine-subset";
import {validateTradeBox,moveTradePrice,type TradeBox} from "../../lib/chart/trade-box";
import {indicator,registry,type IndicatorId} from "../../lib/indicators/engine";
import {evaluateFormula} from "../../lib/indicators/formula";
import {diagnoseFormula} from "../../lib/indicators/diagnostics";
import {walkForward} from "../../lib/strategy/walk-forward";
import {metrics} from "../../lib/strategy/metrics";
import {runAdvanced,type StrategyConfig} from "../../lib/strategy/advanced";
import {backtest,evaluateCandidates,type Result} from "../../lib/strategy/backtest";
import type {HistoricalSeries,AssetClass,Interval,Candle} from "../../lib/market/types";
import {useLiveMarket} from "./use-live-market";
import {useLiveESE,useESEDrawings} from "./use-live-ese";
import ESELivePanel from "./ese-live-panel";
import CloudMonitor from "./cloud-monitor";
import SignalNoticeCenter from "./signal-notice-center";
import {auditHistory} from "../../lib/market/history-audit";
import {readResearchDay,writeResearchDay,readWorkspaceSeries,writeWorkspaceSeries} from "../../lib/market/research-cache";
import {intervals,exchanges} from "../../lib/market/catalog";
import {chartTimezones,formatChartTimestamp,type ChartTimezone,type InterfaceLanguage} from "../../lib/chart/time";
import {labelForTab,mainTabs,secondaryTabs} from "../../lib/ui/i18n";
import {indicatorRules} from "../../lib/strategy/indicator-signals";
const labels:Record<Interval,string>={"1min":"M1","5min":"M5","15min":"M15","30min":"M30","45min":"M45","1h":"H1","2h":"H2","4h":"H4","8h":"H8","1d":"D1","1w":"W1","1mo":"MN1"};
const defaultFormula='{"op":"ema","period":10,"source":{"field":"close"}}';
const tabs=["NHC ESE","Market & Chart","Indicators","Pine Editor","Custom Lab","Backtesting","Optimization","Alerts","Research Reports","Version History","System Settings"] as const;
type Saved={id:string;name:string;formula:string;created:string};
const fmt=(x:number|null|undefined,d=2)=>x===null||x===undefined?"—":Number(x).toLocaleString("id-ID",{maximumFractionDigits:d,minimumFractionDigits:d});
export default function Workspace(){
  const [tab,setTab]=useState<typeof tabs[number]>("Market & Chart"),[dark,setDark]=useState(true);
  const [railCollapsed,setRailCollapsed]=useState(false);
  const [alertHealth,setAlertHealth]=useState<{emailConfigured:boolean;monitorActive:boolean;deliveryVerified:boolean}|null>(null);
  useEffect(()=>{if(tab!=="Alerts")return;let active=true;setAlertHealth(null);fetch("/api/nhc-ese/email-status",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("STATUS");const v=await r.json();if(active)setAlertHealth(v)}).catch(()=>{});return()=>{active=false}},[tab]);
  const [language,setLanguage]=useState<InterfaceLanguage>("id");
  const [chartTimezone,setChartTimezone]=useState<ChartTimezone>("Asia/Jakarta");
  const t=(id:string,en:string)=>language==="id"?id:en;
  const [asset,setAsset]=useState<AssetClass>("commodity"),[symbol,setSymbol]=useState("XAU/USD"),[timeframe,setTimeframe]=useState<Interval>("1min"),[exchange,setExchange]=useState(""),[provider,setProvider]=useState(""),[series,setSeries]=useState<HistoricalSeries|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("Data belum dimuat. Pilih simbol dan klik Muat data.");
  const [liveEnabled,setLiveEnabled]=useState(true),[startDate,setStartDate]=useState(""),[endDate,setEndDate]=useState(""),[researchBusy,setResearchBusy]=useState(false);
  const [historyYear,setHistoryYear]=useState(2025),[historyLoading,setHistoryLoading]=useState(false),[historyProgress,setHistoryProgress]=useState("");
  const archiveAutoStarted=useRef(false);
  const [kind,setKind]=useState<"candles"|"line"|"bar"|"area">("candles"),[volume,setVolume]=useState(true),[selected,setSelected]=useState<IndicatorId[]>(["SMA","EMA"]),[period,setPeriod]=useState(14);
  const [indicatorPeriods,setIndicatorPeriods]=useState<Partial<Record<IndicatorId,number>>>({SMA:20,EMA:9,RSI:14,BB:20});
  const [indicatorColors,setIndicatorColors]=useState<Partial<Record<IndicatorId,string>>>({SMA:"#fbbf24",EMA:"#38bdf8",RSI:"#a78bfa"});
  const [library,setLibrary]=useState<SavedIndicator[]>([]);
  const [libraryMessage,setLibraryMessage]=useState("");
  const [pineActive,setPineActive]=useState(false);
  const [customActive,setCustomActive]=useState(false);
  const restoreRef=useRef(false);
  const restoreHistoryView=useRef<{offset:number;jump:string}|null>(null);
  const [pineProgram,setPineProgram]=useState<PineProgram|null>(null);
  const [pineOverrides,setPineOverrides]=useState<Record<string,number>>({});
  const [pineSource,setPineSource]=useState(DEFAULT_PINE);
  const [pineInputValues,setPineInputValues]=useState<Record<string,number|string|boolean>>({});
  const [pineStyleOverrides,setPineStyleOverrides]=useState<Record<string,PineStyle>>({});
  const [runtimePine,setRuntimePine]=useState<RuntimePineResult|null>(null);
  const [runtimeWindowKey,setRuntimeWindowKey]=useState("");
  const [pineSettingsOpen,setPineSettingsOpen]=useState(false);
  const [pineRunning,setPineRunning]=useState(false),[pineMessage,setPineMessage]=useState("");
  const [savedTradeBoxes,setSavedTradeBoxes]=useState<Record<string,TradeBox>>({});
  const tradeBoxKey=series?series.asset+":"+series.symbol.toUpperCase()+":"+
    (series.provider==="biquote"?"live":"research"):null;
  const tradeBox=tradeBoxKey?savedTradeBoxes[tradeBoxKey]??null:null;
  function setTradeBox(next:TradeBox|null|((old:TradeBox|null)=>TradeBox|null)){
    if(!tradeBoxKey)return;
    setSavedTradeBoxes(old=>{
      const proposed=typeof next==="function"?next(old[tradeBoxKey]??null):next;
      const updated={...old};
      if(proposed)updated[tradeBoxKey]=proposed;
      else delete updated[tradeBoxKey];
      return updated;
    });
  }
  const [pickTradePrice,setPickTradePrice]=useState<"entry"|"takeProfit"|"stopLoss"|null>(null);
  const [watch,setWatch]=useState<string[]>([]),[versions,setVersions]=useState<Saved[]>([]),[ready,setReady]=useState(false);
  const [formula,setFormula]=useState(defaultFormula),[customName,setCustomName]=useState("Custom EMA"),[customTrace,setCustomTrace]=useState<Trace|null>(null),[labMessage,setLabMessage]=useState("");
  const [fast,setFast]=useState(5),[slow,setSlow]=useState(10),[fee,setFee]=useState(10),[slippage,setSlippage]=useState(5),[result,setResult]=useState<Result|null>(null),[optim,setOptim]=useState<ReturnType<typeof evaluateCandidates>|null>(null),[strategyMessage,setStrategyMessage]=useState("");
  const [walk,setWalk]=useState<ReturnType<typeof walkForward>|null>(null),[diagnosis,setDiagnosis]=useState<ReturnType<typeof diagnoseFormula>|null>(null);
  const [advanced,setAdvanced]=useState<ReturnType<typeof runAdvanced>|null>(null),[direction,setDirection]=useState<StrategyConfig["direction"]>("LONG"),[rule,setRule]=useState<StrategyConfig["rule"]>("SMA_CROSS"),[allocation,setAllocation]=useState(50),[stop,setStop]=useState(2),[target,setTarget]=useState(4),[spread,setSpread]=useState(2);
  const [alertPrice,setAlertPrice]=useState(""),[alertType,setAlertType]=useState<"above"|"below">("above"),[alertReport,setAlertReport]=useState("");
  useEffect(()=>{try{
    setLibrary(readIndicatorLibrary());
    const saved=JSON.parse(localStorage.getItem("ntp-workspace-v2")||"null");
    if(saved&&typeof saved==="object"){
      restoreRef.current=true;
      restoreHistoryView.current={offset:Number.isFinite(saved.viewOffset)?Math.max(0,saved.viewOffset):0,jump:typeof saved.chartJumpDate==="string"?saved.chartJumpDate:""};
      // Home opens the original Market & Chart; retain other saved workspace preferences.
      if(typeof saved.dark==="boolean")setDark(saved.dark);
      if(["stock","forex","commodity"].includes(saved.asset))setAsset(saved.asset);
      if(typeof saved.symbol==="string"&&saved.symbol.length<=60)setSymbol(saved.symbol);
      if(saved.timeframe in labels)setTimeframe(saved.timeframe);
      if(typeof saved.exchange==="string")setExchange(saved.exchange);
      if(typeof saved.provider==="string")setProvider(saved.provider);
      if(typeof saved.liveEnabled==="boolean")setLiveEnabled(saved.liveEnabled);
      if(["candles","line","bar","area"].includes(saved.kind))setKind(saved.kind);
      if(typeof saved.volume==="boolean")setVolume(saved.volume);
      if(Array.isArray(saved.selected))setSelected(saved.selected.filter((id:unknown)=>registry.some(r=>r[0]===id)));
      if(typeof saved.pineSource==="string"&&saved.pineSource.length<=200000){
        setPineSource(saved.pineSource);setPineInputValues(saved.pineInputs??{});
        setPineStyleOverrides(saved.pineStyles??{});setPineActive(saved.pineActive===true);
        setPineOverrides(Object.fromEntries(Object.entries(saved.pineInputs??{}).filter(([,v])=>typeof v==="number")) as Record<string,number>);
      }
      if(typeof saved.formula==="string"&&saved.formula.length<=20000){setFormula(saved.formula);setCustomName(saved.customName??"Custom");setCustomActive(saved.customActive===true)}
      if(typeof saved.startDate==="string")setStartDate(saved.startDate);
      if(typeof saved.endDate==="string")setEndDate(saved.endDate);
      if(Number.isInteger(saved.historyYear)&&saved.historyYear>=2021&&saved.historyYear<=2025)setHistoryYear(saved.historyYear);
      if(indicatorRules.some(r=>r.id===saved.rule))setRule(saved.rule);
      if(["LONG","SHORT","BOTH"].includes(saved.direction))setDirection(saved.direction);
      for(const [key,setter] of Object.entries({fast:setFast,slow:setSlow,period:setPeriod,fee:setFee,slippage:setSlippage,allocation:setAllocation,stop:setStop,target:setTarget,spread:setSpread})){
        if(typeof saved[key]==="number"&&Number.isFinite(saved[key]))setter(saved[key]);
      }
    }
    const w=localStorage.getItem("ntp-starred-v2"),v=localStorage.getItem("ntp-formulas-v1");
    const savedLanguage=localStorage.getItem("ntp-ui-lang-v1");
    const savedZone=localStorage.getItem("ntp-chart-tz-v1");
    if(savedLanguage==="id"||savedLanguage==="en")setLanguage(savedLanguage);
    if(chartTimezones.some(zone=>zone.id===savedZone))setChartTimezone(savedZone as ChartTimezone);
    const ps=localStorage.getItem("ntp-indicator-periods-v1"),cs=localStorage.getItem("ntp-indicator-colors-v1");
    const storedDrawings=localStorage.getItem("ntp-tradeboxes-v1");
    if(w){
      const parsed=JSON.parse(w);
      if(Array.isArray(parsed))setWatch(parsed.filter((entry:unknown)=>
        typeof entry==="string"&&/^(stock|forex|commodity):[^:]+(?::[^:]+)?$/.test(entry)).slice(0,100));
    }
    if(v)setVersions(JSON.parse(v));
    if(ps){const parsed=JSON.parse(ps);if(parsed&&typeof parsed==="object")setIndicatorPeriods(parsed)}
    if(cs){const parsed=JSON.parse(cs);if(parsed&&typeof parsed==="object")setIndicatorColors(parsed)}
    if(storedDrawings){
      const parsed=JSON.parse(storedDrawings);
      if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed)){
        const valid:Record<string,TradeBox>={};
        for(const [key,val] of Object.entries(parsed).slice(0,30)){
          if(!key||key.length>150||!val||typeof val!=="object")continue;
          const b=val as TradeBox;
          try{validateTradeBox(b);if(b.enabled===true)valid[key]=b}catch{}
        }
        setSavedTradeBoxes(valid);
      }
    }
  }catch{}setReady(true)},[]);
  useEffect(()=>{if(ready){try{
    localStorage.setItem("ntp-starred-v2",JSON.stringify(watch));
    localStorage.setItem("ntp-ui-lang-v1",language);
    localStorage.setItem("ntp-chart-tz-v1",chartTimezone);
    localStorage.setItem("ntp-formulas-v1",JSON.stringify(versions));
    localStorage.setItem("ntp-indicator-periods-v1",JSON.stringify(indicatorPeriods));
    localStorage.setItem("ntp-indicator-colors-v1",JSON.stringify(indicatorColors));
    localStorage.setItem("ntp-tradeboxes-v1",JSON.stringify(savedTradeBoxes));
  }catch{}}},[watch,versions,indicatorPeriods,indicatorColors,savedTradeBoxes,language,chartTimezone,ready]);
  function saveIndicator(item:SavedIndicator){
    const next=upsertIndicator(library,item);
    try{localStorage.setItem(LIBRARY_KEY,JSON.stringify(next));setLibrary(next);setLibraryMessage(item.name+" tersimpan. Tersedia di Backtesting.")}
    catch{setLibraryMessage("Gagal menyimpan: kapasitas browser tidak cukup.")}
  }
  function savePine(source:string,inputs:Record<string,number|string|boolean>,styles:Record<string,PineStyle>,name?:string){
    saveIndicator({id:crypto.randomUUID(),kind:"pine",name:name??source.match(/(?:indicator|strategy)\s*\(\s*"([^"]+)"/)?.[1]??"Pine",source,inputs,styles,created:new Date().toISOString()});
  }
  const starKey=asset+":"+symbol.trim().toUpperCase()+
    (asset==="stock"&&exchange?":"+exchange:"");
  const starred=watch.includes(starKey);
  function toggleWatchlist(){
    if(!symbol.trim()||symbol.length>60)return;
    setWatch(old=>old.includes(starKey)?old.filter(x=>x!==starKey):[...old,starKey].slice(-100));
  }
  function pickStarred(key:string){
    const [itemAsset,itemSymbol,itemExchange]=key.split(":");
    if(!itemSymbol||!["stock","forex","commodity"].includes(itemAsset))return;
    const nextAsset=itemAsset as AssetClass;
    setAsset(nextAsset);setSymbol(itemSymbol);setExchange(itemExchange??"");setProvider("");
    setTab("Market & Chart");
    void loadData(undefined,{asset:nextAsset,symbol:itemSymbol,interval:timeframe,provider:"",exchange:itemExchange??""});
  }
  const live=useLiveMarket(series,liveEnabled);
  const allCandles=useMemo(()=>series?.provider==="biquote"?live.confirmedCandles??series.candles:series?.candles??[],[series,live.confirmedCandles]);
  const [historyCatalog,setHistoryCatalog]=useState<HistoryManifest[]>([]);
  const [storageStatus,setStorageStatus]=useState("Memeriksa penyimpanan lokal…");
  const [storageBusy,setStorageBusy]=useState(false);
  useEffect(()=>{if(ready)void listHistory().then(setHistoryCatalog).catch(e=>setStorageStatus("ERROR — "+String(e)))},[ready]);
  useEffect(()=>{
    if(!ready||!series||!allCandles.length)return;
    let active=true;
    setStorageStatus("Menyimpan histori…");
    void writeWorkspaceSeries({...series,candles:allCandles}).then(m=>{
      if(active){
       setHistoryCatalog(old=>[m,...old.filter(x=>x.key!==m.key)]);
       setStorageStatus("TERSIMPAN LOKAL — "+m.count.toLocaleString("id-ID")+" candle");
      }
    }).catch(e=>{if(active)setStorageStatus("GAGAL SIMPAN — "+(e instanceof Error?e.message:String(e)))});
    return()=>{active=false};
  },[ready,series,allCandles]);
  async function openStoredHistory(key:string){
    if(busy||researchBusy||storageBusy)return;
    setStorageBusy(true);
    try{
      const stored=await loadHistory(key,"archive");
      if(!stored)throw Error("Arsip tidak ditemukan");
      setLiveEnabled(false);setSeries(stored);setAsset(stored.asset);setSymbol(stored.symbol);setTimeframe(stored.interval);setExchange(stored.exchange??"");setProvider("");
      setStartDate("");setEndDate("");setViewOffset(0);setChartJumpDate("");setResult(null);setAdvanced(null);setOptim(null);setWalk(null);setDiagnosis(null);
      setMessage("ARSIP LOKAL — "+stored.provider+" · "+stored.candles.length.toLocaleString("id-ID")+" candle · tidak live");
    }catch(e){setStorageStatus("ERROR — "+(e instanceof Error?e.message:String(e)))}
    finally{setStorageBusy(false)}
  }
  const [viewOffset,setViewOffset]=useState(0),[chartJumpDate,setChartJumpDate]=useState("");
  useEffect(()=>{if(!series)return;if(restoreHistoryView.current){setViewOffset(Math.min(restoreHistoryView.current.offset,Math.max(0,series.candles.length-1)));setChartJumpDate(restoreHistoryView.current.jump);restoreHistoryView.current=null}else{setViewOffset(0);setChartJumpDate("")}},[series]);
  useEffect(()=>{if(ready){try{
    localStorage.setItem("ntp-workspace-v2",JSON.stringify({tab,dark,asset,symbol,timeframe,exchange,provider,liveEnabled,kind,volume,selected,pineSource,pineInputs:pineInputValues,pineStyles:pineStyleOverrides,pineActive,formula,customName,customActive,startDate,endDate,historyYear,viewOffset,chartJumpDate,rule,direction,fast,slow,period,fee,slippage,allocation,stop,target,spread}));
  }catch{setLibraryMessage("Penyimpanan browser penuh; ekspor Pine untuk cadangan.")}}},[ready,tab,dark,asset,symbol,timeframe,exchange,provider,liveEnabled,kind,volume,selected,pineSource,pineInputValues,pineStyleOverrides,pineActive,formula,customName,customActive,startDate,endDate,historyYear,viewOffset,chartJumpDate,rule,direction,fast,slow,period,fee,slippage,allocation,stop,target,spread]);
  const chartEnd=Math.max(0,allCandles.length-viewOffset);
  const chartStart=Math.max(0,chartEnd-2500);
  const candles=useMemo(()=>allCandles.slice(chartStart,chartEnd),[allCandles,chartStart,chartEnd]);
  function jumpToChartDate(date:string){
    setChartJumpDate(date);
    if(!date||!allCandles.length)return;
    let left=0,right=allCandles.length;
    while(left<right){const mid=(left+right)>>>1;if(allCandles[mid].date.slice(0,10)<date)left=mid+1;else right=mid}
    const end=Math.min(allCandles.length,Math.max(2500,left+1250));
    setViewOffset(Math.max(0,allCandles.length-end));
  }
  const historyAudit=useMemo(()=>series&&series.candles.length?auditHistory(series.candles,series.interval):null,[series]);
  const researchCandles=useMemo(()=>allCandles.filter(c=>(!startDate||c.date.slice(0,10)>=startDate)&&(!endDate||c.date.slice(0,10)<=endDate)),[allCandles,startDate,endDate]);
  const eseLive=useLiveESE(series,allCandles);
  const [showSignalTest,setShowSignalTest]=useState(false);
  const isBiquoteLive=series?.provider==="biquote"&&!series.offline;
  const isHistoricalSource=Boolean(series&&!isBiquoteLive);
  const activeMarketMode=isBiquoteLive?"LIVE · BIQUOTE":isHistoricalSource?"HISTORI · TIDAK LIVE":"BELUM DIMUAT";
  const liveStatusLabel=isHistoricalSource?"TIDAK BERLAKU UNTUK HISTORI":live.state;
  const outputs=useMemo(()=>selected.map(id=>indicator(id,candles,indicatorPeriods[id]??period)),[selected,candles,period,indicatorPeriods]);
  const pineWindowKey=candles.length?candles[0].date+":"+candles.at(-1)!.date+":"+candles.length+":"+candles.at(-1)!.close:"";
  const comparisonInputs=useMemo(()=>inspectPineInputs(pineSource),[pineSource]);
  const screenshotPreset:Record<string,number>={swingLen:5,emaFastLen:20,emaSlowLen:50,atrLen:14,atrMult:1.5,rr:1.5,pipSize:.01,minSL:500,maxSL:500,lotSize:.01};
  const matchingScalping=/Forex High-Confidence Scalping V1\.2/.test(pineSource)&&Object.keys(screenshotPreset).every(k=>comparisonInputs.some(p=>p.key===k&&typeof p.defaultValue==="number"));
  const currentRuntime=runtimeWindowKey===pineWindowKey?runtimePine:null;
  const eseDrawings=useESEDrawings(eseLive,candles,Boolean(isBiquoteLive&&series?.symbol==="XAU/USD"&&series.interval==="1min"));
  const combinedDrawings=useMemo(()=>({boxes:[...(currentRuntime?.drawings.boxes??[]),...eseDrawings.boxes],lines:[...(currentRuntime?.drawings.lines??[]),...eseDrawings.lines],labels:[...(currentRuntime?.drawings.labels??[]),...eseDrawings.labels],trades:currentRuntime?.drawings.trades??[]}),[currentRuntime,eseDrawings]);
  const extendedPineLines=useMemo<Trace[]>(()=>currentRuntime?.plots.filter(p=>
    pineStyleOverrides[p.name]?.visible!==false).map(p=>({
      name:p.name,values:p.values,color:pineStyleOverrides[p.name]?.color??p.color,
      width:pineStyleOverrides[p.name]?.width??p.width
    }))??[],[currentRuntime,pineStyleOverrides]);
  const pineLines=useMemo(()=>{
    if(!pineProgram||!candles.length)return [];
    try{return runPineSubset(pineProgram,candles,pineOverrides)}catch{return []}
  },[pineProgram,candles,pineOverrides]);
  const overlay=useMemo<Trace[]>(()=>[
    ...outputs.filter(o=>o.overlay).flatMap(o=>Object.entries(o.lines).map(([name,values])=>({name:o.id+" "+name,values,color:indicatorColors[o.id]}))),
    ...(customTrace?[customTrace]:[]),
    ...(pineProgram?.overlay?pineLines.filter(p=>pineStyleOverrides[p.name]?.visible!==false)
      .map(p=>({...p,color:pineStyleOverrides[p.name]?.color??p.color,
        width:pineStyleOverrides[p.name]?.width??p.width})):[]),
    ...(/\boverlay\s*=\s*true\b/.test(pineSource)?extendedPineLines:[])
  ],[outputs,customTrace,pineProgram,pineLines,indicatorColors,pineSource,extendedPineLines,pineStyleOverrides]);
  const oscillators=useMemo(()=>outputs.filter(o=>!o.overlay),[outputs]);
  async function applyPineSettings(value:PineSettingsValue){
    setPineSettingsOpen(false);setPineSource(value.source);
    setPineInputValues(value.inputs);setPineStyleOverrides(value.styles);
    setPineMessage("");
    if(!candles.length)return;
    if(!runtimePine){
      try{
        const compiled=compilePineSubset(value.source);
        const numbers=Object.fromEntries(Object.entries(value.inputs)
          .filter(([,val])=>typeof val==="number")) as Record<string,number>;
        runPineSubset(compiled,candles,numbers);
        setPineProgram(compiled);setPineOverrides(numbers);setPineActive(true);
        setPineMessage("Pengaturan Pine diperbarui.");return;
      }catch{/* fallback to validated independent runtime */}
    }
    setPineRunning(true);
    try{
      const result=await executePineWorker(value.source,candles,value.inputs);
      setRuntimePine(result);setRuntimeWindowKey(pineWindowKey);
      setPineProgram(null);setPineActive(true);
      setPineMessage("Pine eksperimental · "+result.signals.length+" order tercatat."+(result.warnings?.length?" "+result.warnings.join(" | "):" Uji kesesuaian hasil sebelum trading."));
    }catch(e){setRuntimePine(null);setPineProgram(null);setRuntimeWindowKey("");setPineMessage("Pine error: "+(e instanceof Error?e.message:"Tidak kompatibel"))}
    finally{setPineRunning(false)}
  }
  // Reload only calculation/data; keep the selected layout and active Pine configuration.
  const restoredPineKey=useRef("");
  useEffect(()=>{
    if(!ready||!pineActive||!candles.length||pineProgram||runtimeWindowKey===pineWindowKey||pineRunning)return;
    const key=pineWindowKey+"|"+pineSource+"|"+JSON.stringify(pineInputValues);
    if(restoredPineKey.current===key)return;
    restoredPineKey.current=key;
    void applyPineSettings({source:pineSource,inputs:pineInputValues,styles:pineStyleOverrides});
  },[ready,pineActive,pineWindowKey,pineSource,pineInputValues,pineProgram,runtimeWindowKey,pineRunning]);
  useEffect(()=>{
    if(!ready||!customActive||!candles.length)return;
    try{setCustomTrace({name:customName,values:evaluateFormula(JSON.parse(formula),candles)})}
    catch{setCustomTrace(null)}
  },[ready,customActive,customName,formula,candles]);
  const last=allCandles.at(-1),displayLast=liveEnabled?live.candle??last:last;
  function useClickedTradePrice(price:number){
    if(!pickTradePrice||!tradeBox)return;
    try{
      const next=moveTradePrice(tradeBox,pickTradePrice,price);
      setTradeBox(next);
      setPickTradePrice(null);
    }catch{/* invalid price: keep selection active until a valid price is clicked */}
  }
  const researchFrom=researchCandles[0]?.date,researchTo=researchCandles.at(-1)?.date;
  function equityChart(equity:{date:string;value:number}[]){const step=Math.max(1,Math.ceil(equity.length/2000));const indices=Array.from({length:Math.ceil(equity.length/step)},(_,i)=>i*step);if(indices.at(-1)!==equity.length-1)indices.push(equity.length-1);return {candles:indices.map(i=>researchCandles[i]).filter(Boolean),traces:[{name:"Equity",values:indices.map(i=>equity[i]?.value??null)}]}}
  async function loadData(e?:React.FormEvent, override?:{asset:AssetClass;symbol:string;interval:Interval;provider:string;exchange?:string},restore=false){e?.preventDefault();if(busy||researchBusy)return;setBusy(true);if(!restore){setStartDate("");setEndDate("");}setMessage("Mengambil data asli dari provider…");setResult(null);setOptim(null);setWalk(null);setDiagnosis(null);setAdvanced(null);setAlertReport("");setCustomTrace(null);try{const requested=override??{asset,symbol,interval:timeframe,provider};const params=new URLSearchParams({asset:requested.asset,symbol:requested.symbol,interval:requested.interval,...(requested.asset==="stock"&&(requested.exchange??exchange)?{exchange:requested.exchange??exchange}:{}),...(requested.provider?{provider:requested.provider}:{})});const r=await fetch("/api/preview/market?"+params,{cache:"no-store"});const j=await r.json();if(!r.ok||!j.data)throw Error(j.error??"DATA_UNAVAILABLE");let next=j.data as HistoricalSeries;
    if(next.provider==="biquote")try{const cached=await loadHistory(historyKey(next),"recent")??await readWorkspaceSeries();if(cached?.provider===next.provider&&cached.asset===next.asset&&cached.symbol===next.symbol&&cached.interval===next.interval)next={...next,candles:mergeConfirmedHistory(cached.candles,next.candles,next.currentCandle?.date)}}catch{}
    setSeries(next);if(override){setAsset(override.asset);setSymbol(override.symbol);setTimeframe(override.interval);setExchange(override.exchange??"");setProvider(override.provider);if(!restore)setLiveEnabled(true);setHistoryProgress("");setViewOffset(0);setChartJumpDate("");}setMessage("CONNECTED — "+labels[j.data.interval as Interval]+" dari "+j.data.provider+" berhasil dimuat."+(j.data.indicative?" Harga indikatif dari feed broker, bukan harga resmi bursa.":""));}catch(e){setSeries(null);const code=e instanceof Error?e.message:"DATA_UNAVAILABLE";setMessage(code==="TWELVE_DATA_KEY_MISSING"?"NOT CONNECTED — provider Twelve Data belum diaktifkan. IDX, bursa MIC dan timeframe tertentu membutuhkan kredensial serta lisensi yang sesuai.":code==="PROVIDER_ENTITLEMENT_REQUIRED"?"ERROR — simbol/timeframe memerlukan lisensi provider.":"ERROR — "+code+". Tidak ada data simulasi.");}finally{setBusy(false)}}
  async function importHistory(fileList:FileList|null){
    if(!fileList?.length||busy||researchBusy)return;
    const files=Array.from(fileList);
    if(files.length>36){setMessage("ERROR — maksimum 36 file CSV.");return}
    if(files.reduce((sum,file)=>sum+file.size,0)>100*1024*1024){
      setMessage("ERROR — ukuran gabungan CSV maksimum 100 MB.");return
    }
    if(!symbol.trim()){setMessage("Pilih instrumen dan timeframe sebelum impor.");return}
    setBusy(true);setMessage("Memvalidasi "+files.length+" file historis…");
    try{
      const payload=await Promise.all(files.map(async file=>({name:file.name,text:await file.text()})));
      const worker=new Worker(new URL("./history.worker.ts",import.meta.url));
      const value=await new Promise<HistoricalSeries & {sourceFiles:number;overlappingRows:number}>((resolve,reject)=>{
        worker.onmessage=e=>{worker.terminate();e.data.ok?resolve(e.data.series):reject(Error(e.data.error))};
        worker.onerror=()=>{worker.terminate();reject(Error("Data worker failed"))};
        worker.postMessage({files:payload,asset,symbol,interval:timeframe,exchange:asset==="stock"&&exchange?exchange:undefined})
      });
      setSeries({...value,archiveId:crypto.randomUUID(),offline:true});setLiveEnabled(false);setResult(null);setAdvanced(null);setOptim(null);setWalk(null);
      setCustomTrace(null);setDiagnosis(null);setStartDate("");setEndDate("");
      setMessage("IMPORTED — "+value.candles.length.toLocaleString("id-ID")+" candle dari "+
        value.sourceFiles+" file; "+value.overlappingRows+" duplikasi identik digabung. "+
        "Sumber CSV dari pengguna belum diverifikasi independen.");
    }catch(e){setMessage("ERROR — "+(e instanceof Error?e.message:"CSV import failed"))}
    finally{setBusy(false)}
  }
  async function loadAnnualGoldHistory(){
    if(busy||researchBusy||historyLoading)return;
    const year=historyYear;
    setHistoryLoading(true);setBusy(true);
    setHistoryProgress("Memeriksa arsip XAU/USD M1 "+year+"…");
    setMessage("Mengambil data historis XAU/USD M1 dari arsip CC BY 4.0 Sepaul Research…");
    try{
      const key="sepaulresearch:XAUUSD:1min:archive:"+year;
      let cached:Candle[]|null=null;
      try{cached=await readResearchDay(key)}catch{/* IndexedDB may be unavailable */}
      let full:Candle[];
      if(cached?.length && cached.length>=150000){
        full=cached;
        setHistoryProgress("CACHE — "+full.length.toLocaleString("id-ID")+" candle dimuat.");
      }else{
        const worker=new Worker(new URL("./archive.worker.ts",import.meta.url));
        const loaded=await new Promise<HistoricalSeries>((resolve,reject)=>{
          worker.onmessage=e=>{
            if(e.data.phase==="progress"){setHistoryProgress(String(e.data.message));return}
            worker.terminate();
            if(e.data.phase==="done")resolve(e.data.data.series);
            else reject(Error(String(e.data.error??"ARCHIVE_UNAVAILABLE")))
          };
          worker.onerror=()=>{worker.terminate();reject(Error("ARCHIVE_WORKER_FAILED"))};
          worker.postMessage({year});
        });
        full=loaded.candles;
        try{await writeResearchDay(key,full)}catch{/* noncritical: cache not available */}
      }
      if(full.length<150000)throw Error("YEAR_DATA_INCOMPLETE");
      const first=full[0]?.date,last=full.at(-1)?.date;
      if(!first||!last||Number(first.slice(0,4))!==year||Number(last.slice(0,4))!==year||
         Date.parse(last)-Date.parse(first)<350*86400000)
         throw Error("YEAR_RANGE_INCOMPLETE");
      const gold:HistoricalSeries={
        provider:"sepaulresearch-ccby4",asset:"commodity",symbol:"XAU/USD",
        interval:"1min",dataType:"HISTORICAL_INTRADAY",timezone:"UTC",
        candles:full,indicative:true,imported:true
      };
      setSeries({...gold,offline:true});setLiveEnabled(false);setAsset("commodity");setSymbol("XAU/USD");setTimeframe("1min");
      setExchange("");setProvider("");setStartDate("");setEndDate("");
      setResult(null);setOptim(null);setWalk(null);setAdvanced(null);
      setDiagnosis(null);setCustomTrace(null);
      setViewOffset(0);setChartJumpDate("");setTab("Market & Chart");
      setHistoryProgress("PASS — "+full.length.toLocaleString("id-ID")+" candle; "+
        first.slice(0,10)+" s.d. "+last.slice(0,10));
      setMessage("HISTORI TAHUNAN "+year+" — "+full.length.toLocaleString("id-ID")+
        " candle XAU/USD M1 dari Sepaul Research (CC BY 4.0; feed OTC CFD, bukan harga bursa terpusat). "+
        "Grafik menampilkan jendela hingga 2.500 candle yang dapat digeser; backtest memakai seluruh tahun.");
    }catch(e){
      setHistoryProgress("ERROR — "+(e instanceof Error?e.message:"ARCHIVE_UNAVAILABLE"));
      setMessage("ERROR — histori tahunan belum dimuat. Data pendek Biquote tidak akan diklaim sebagai satu tahun.");
    }finally{setBusy(false);setHistoryLoading(false)}
  }
  function executeResearch(mode:"basic"|"advanced"|"holdout"|"walk"){if(researchBusy||!series||researchCandles.length===0)return;setResearchBusy(true);setStrategyMessage("Menghitung "+researchCandles.length.toLocaleString("id-ID")+" candle…");const worker=new Worker(new URL("./research.worker.ts",import.meta.url));worker.onmessage=e=>{worker.terminate();setResearchBusy(false);if(!e.data.ok){setStrategyMessage(e.data.error??"Research failed");return}if(mode==="basic")setResult(e.data.result);else if(mode==="advanced")setAdvanced(e.data.result);else if(mode==="holdout")setOptim(e.data.result);else setWalk(e.data.result);setStrategyMessage("PASS — perhitungan selesai; candle terbuka tidak digunakan.")};worker.onerror=()=>{worker.terminate();setResearchBusy(false);setStrategyMessage("ERROR — research worker failed")};worker.postMessage({mode,candles:researchCandles,fast,slow,fee,slippage,config:{rule,direction,fast,slow,period,allocationPct:allocation,stopPct:stop,targetPct:target,feeBps:fee,spreadBps:spread,slippageBps:slippage}})}
  useEffect(()=>{
    if(!ready||archiveAutoStarted.current)return;
    archiveAutoStarted.current=true;
    // Prioritize the lightweight low-latency live chart on normal startup.
    // Historical archives (~48 MB) are loaded only by explicit user action.
    const mode=typeof window!=="undefined"
      ?new URLSearchParams(window.location.search).get("autoHistory"):null;
    if(mode==="off")return; // stable local browser test / manual mode
    if(mode==="on"){void loadAnnualGoldHistory();return;}
    if(restoreRef.current){
      void (async()=>{
        try{
          const cached=await readWorkspaceSeries();
          if(cached&&cached.asset===asset&&cached.symbol===symbol&&cached.interval===timeframe&&(cached.provider!=="biquote"||cached.offline)){
            setSeries(cached);if(cached.offline)setLiveEnabled(false);setMessage("Workspace dipulihkan · "+cached.provider);return;
          }
        }catch{/* restore provider request below */}
        void loadData(undefined,{asset,symbol,interval:timeframe,provider,exchange},true);
      })();return;
    }
    void loadData(undefined,{asset:"commodity",symbol:"XAU/USD",interval:"1min",provider:"biquote"});
  },[ready]);
  const runBacktest=()=>executeResearch("basic"),optimize=()=>executeResearch("holdout"),runAdvancedTest=()=>executeResearch("advanced");
  function exportReport(){if(!series||(!result&&!advanced&&!optim&&!walk))return;const payload={version:"0.5.0",provider:series.provider,sourceUrl:series.provider==="sepaulresearch-ccby4"?"https://github.com/sepaulresearch/market-datasets":undefined,sourceLicense:series.provider==="sepaulresearch-ccby4"?"CC BY 4.0":undefined,asset:series.asset,symbol:series.symbol,interval:series.interval,from:researchFrom,to:researchTo,observations:researchCandles.length,dataAudit:historyAudit,baseline:result,advanced,holdout:optim,walkForward:walk,approval:"REQUIRED"};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="ntp-research-report.json";a.click();URL.revokeObjectURL(url)}
  const runWalk=()=>executeResearch("walk");
  function applyFormula(save=false){setLabMessage("");try{const values=evaluateFormula(JSON.parse(formula),candles);if(candles.length===0)throw Error("Muat data asli terlebih dahulu.");setCustomTrace({name:customName,values});setCustomActive(true);setDiagnosis(diagnoseFormula(JSON.parse(formula),candles));if(save)setVersions(v=>[...v,{id:crypto.randomUUID(),name:customName,formula,created:new Date().toISOString()}]);setLabMessage(save?"Formula tervalidasi dan versi baru tersimpan di perangkat.":"Formula dihitung; buka Market & Chart untuk melihat hasil.")}catch(e){setLabMessage(e instanceof Error?e.message:"Invalid formula")}}
  const summary=(r:Result)=><div className="metrics"><div>Return <strong>{fmt(r.totalReturnPct)}%</strong></div><div>Max drawdown <strong>{fmt(r.maxDrawdownPct)}%</strong></div><div>Win rate <strong>{fmt(r.winRatePct)}{r.winRatePct===null?"":"%"}</strong></div><div>Profit factor <strong>{fmt(r.profitFactor)}</strong></div><div>Closed trades <strong>{r.trades.length}</strong></div><div>Observasi <strong>{r.observations}</strong></div></div>;
  const priorClose=allCandles.length>1?allCandles.at(-2)?.close:undefined;
  const move=displayLast&&priorClose!==undefined?displayLast.close-priorClose:null;
  const movePct=move!==null&&priorClose?100*move/priorClose:null;
  const feedActive=Boolean(liveEnabled&&isBiquoteLive&&["LIVE_INDICATIVE","POLLING_INDICATIVE"].includes(live.state));
  const navIcons:Record<string,string>={"Market & Chart":"▥","NHC ESE":"◈","Indicators":"ƒ","Pine Editor":"⌘","Backtesting":"↶","Optimization":"◇","Custom Lab":"＋","Alerts":"◉","Research Reports":"▤","Version History":"◷","System Settings":"⚙"};
  const navLabel=(name:typeof tabs[number])=>name==="NHC ESE"?"NHC ESE":labelForTab(name,language);
  return <main className={(dark?"workspace":"workspace light")+" ntp5"+(railCollapsed?" railCollapsed":"")}>
    <header className="appHeader">
      <div className="brandBlock"><span className="ntpMonogram" aria-hidden="true">N</span><div><span className="brand">NTP <b>5.3</b></span><small>PROFESSIONAL TRADING TERMINAL</small></div></div>
      <div className="headerActions"><span className={"terminalStatus"+(feedActive?" connected":"")}><i/>{feedActive?"LIVE · INDICATIVE":series?liveStatusLabel:"DATA NOT LOADED"}</span><span className="terminalMode">RESEARCH / PREVIEW</span>
        <label className="compactControl">{t("Bahasa","Language")}
          <select aria-label="Language" value={language} onChange={e=>setLanguage(e.target.value as InterfaceLanguage)}>
            <option value="id">Bahasa Indonesia</option><option value="en">English</option>
          </select>
        </label>
        <button type="button" className="themeButton" onClick={()=>setDark(!dark)}>
          {dark?t("☀ Terang","☀ Light"):t("☾ Gelap","☾ Dark")}
        </button>
      </div>
    </header>
    <div className="terminalShell">
      <nav className="ntpRail" aria-label="Main navigation">
        <button type="button" className="railToggle" onClick={()=>setRailCollapsed(v=>!v)} aria-expanded={!railCollapsed} title="Toggle navigation">☰ <span>WORKSPACE</span></button>
        {(["Market & Chart","NHC ESE",...mainTabs.filter(n=>n!=="Market & Chart"),...secondaryTabs] as (typeof tabs[number])[]).map(name=><button key={name} type="button" title={navLabel(name)} className={tab===name?"active":""} aria-current={tab===name?"page":undefined} onClick={()=>setTab(name)}><i aria-hidden="true">{navIcons[name]}</i><span>{navLabel(name)}</span></button>)}
        <div className="railBottom"><i/> <span>SIMULATION ONLY</span></div>
      </nav>
      <div className="workspaceGrid ntpDesk">
        <section className="panel terminalMain">
      <div className="terminalBreadcrumb"><span>WORKSPACE</span><span> / </span><strong>{navLabel(tab)}</strong><span className="terminalMode">{tab==="Market & Chart"?"MARKET TERMINAL":"RESEARCH LAB"}</span></div>
      {tab==="NHC ESE"&&<>
        <div className="sectionTitleRow"><div><h1>NHC Scalping V1.3 — Equity Stability Engine</h1><small>{t("Indikator native NTP · XAUUSD M1 · grafik historis otomatis","Native NTP indicator · XAUUSD M1 · automatic historical chart")}</small></div><a href="/nhc-ese/index.html" target="_blank" rel="noopener noreferrer">{t("Buka layar penuh","Open full screen")}</a></div>
        <ESELivePanel view={eseLive}/><iframe title="NHC ESE — grafik, indikator dan backtesting" src="/nhc-ese/index.html?embed=1" style={{display:"block",width:"100%",height:"min(1650px, 175vh)",minHeight:640,border:"1px solid var(--border)",borderRadius:9,background:"#0c1421"}} allowFullScreen/>
      </>}
      {tab==="Market & Chart"&&<><div className="eseMonitorStrip"><strong>ESE LIVE SIMULATION</strong><span className={eseLive.status==="MONITORING_SIMULATION"?"up":"amber"}>{eseLive.status==="WARMING_UP"?"Warm-up "+eseLive.bars.toLocaleString("id-ID")+" / 9.000":eseLive.status}</span><button type="button" onClick={()=>setTab("Alerts")}>Status & sinyal</button></div><div className="pineActiveToolbar"><span>NHC Scalping V1.3 ESE · XAUUSD M1</span><button type="button" onClick={()=>setTab("NHC ESE")}>{t("Lihat indikator & grafik","View indicator & chart")}</button></div><form className="controls" onSubmit={loadData}><label>{t("Pasar","Market")}<select value={asset} onChange={e=>{const a=e.target.value as AssetClass;setAsset(a);setExchange("");setProvider("");setSymbol(a==="stock"?"IBM":a==="commodity"?"XAU/USD":"EUR/USD")}}><option value="stock">Stocks</option><option value="forex">Forex</option><option value="commodity">Gold / Commodity</option></select></label><label>{t("Simbol","Symbol")}<input value={symbol}
          onChange={e=>setSymbol(e.target.value)} placeholder="XAU/USD · EUR/USD · BBCA"/></label>
        <button type="button" className={"starToggle"+(starred?" isStarred":"")}
          aria-pressed={starred} title={starred?t("Hapus bintang","Unstar"):t("Tambahkan ke watchlist","Add to watchlist")}
          onClick={toggleWatchlist}>{starred?"★":"☆"}</button>{asset==="stock"&&<label>Exchange<select value={exchange} onChange={e=>{setExchange(e.target.value);setProvider("");if(e.target.value==="XIDX")setSymbol("BBCA")}}>{exchanges.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}<label>{t("Kerangka Waktu","Timeframe")}<select value={timeframe} onChange={e=>setTimeframe(e.target.value as Interval)}>{intervals.map(t=><option key={t} value={t}>{labels[t]}</option>)}</select></label><label>{t("Sumber","Provider")}<select value={provider} onChange={e=>setProvider(e.target.value)}><option value="">Auto</option><option value="alpha-vantage">Alpha Vantage</option><option value="biquote">Biquote (indicative)</option><option value="twelve-data">Twelve Data</option></select></label><button className="primary" disabled={busy||researchBusy} type="submit">{busy?t("Memuat…","Loading…"):t("Muat Data","Load Data")}</button></form>{(!series||message.startsWith("ERROR")||message.startsWith("NOT CONNECTED"))&&
        <p className="message compactMessage" role="status">{message}</p>}
      <div className="marketTopbar">
        <span className={"modeChip"+(isBiquoteLive?" activeLive":"")}>
          {isBiquoteLive?"● LIVE · BIQUOTE":series?t("HISTORI","HISTORY"):"—"}
        </span>
        <button type="button" disabled={busy||researchBusy}
          onClick={()=>void loadData(undefined,{asset:"commodity",symbol:"XAU/USD",interval:"1min",provider:"biquote"})}>
          {t("Emas Live","Gold Live")}
        </button>
        <button type="button" disabled={busy||researchBusy}
          onClick={()=>void loadAnnualGoldHistory()}>{t("Histori 1 Tahun","1-Year History")}</button>
        <label className="compactControl">{t("Zona Waktu","Time Zone")}
          <select value={chartTimezone} onChange={e=>setChartTimezone(e.target.value as ChartTimezone)}>
            {chartTimezones.map(zone=><option value={zone.id} key={zone.id}>{zone.label}</option>)}
          </select>
        </label>
        {series&&<small>{allCandles.length.toLocaleString("id-ID")} candles · {series.provider}</small>}
      </div>
      <details className="dataDetails" open={undefined}><summary>Historical Storage 4.0 · {historyCatalog.length} dataset</summary>
        <p className="message" role="status">{storageStatus}</p>
        <p className="subtleDataNote">Prioritas XAU/USD, Forex dan saham AS. Kapasitas buka arsip hingga 600.000 candle; live cache hingga 10.000 dalam memori, histori lama disimpan per hari di browser. Biquote dan arsip broker lain tidak dicampur. Cloud belum terhubung; penyimpanan browser dapat terhapus jika data situs dibersihkan.</p>
        {historyCatalog.length>0&&<div className="tableWrap"><table><thead><tr><th>Instrumen / Provider</th><th>Timeframe</th><th>Candle tersimpan</th><th>Rentang UTC</th><th>Arsip</th></tr></thead><tbody>{historyCatalog.map(m=><tr key={m.key}><td>{m.meta.symbol} · {m.meta.provider}{m.meta.exchange?" · "+m.meta.exchange:""}</td><td>{labels[m.meta.interval]}</td><td>{m.count.toLocaleString("id-ID")}</td><td>{m.first.slice(0,10)} – {m.last.slice(0,10)}</td><td><button disabled={busy||researchBusy||storageBusy||m.count>600000} onClick={()=>void openStoredHistory(m.key)}>Buka histori</button></td></tr>)}</tbody></table></div>}
        <small>Jumlah data aktual tidak sama dengan kapasitas. Histori penuh memerlukan sumber data; aplikasi tertutup tidak mengumpulkan candle live.</small>
      </details>
      <details className="dataDetails"><summary>{t("Data & Riwayat","Data & History")}</summary>
      <div className="controls"><label>Import historical OHLC CSV (1–36 file, total 600.000 candle)<input type="file" accept=".csv,.tsv,text/csv" disabled={busy||researchBusy} multiple onChange={e=>void importHistory(e.target.files)}/></label><label className="inline"><input type="checkbox" checked={Boolean(liveEnabled&&isBiquoteLive)} disabled={!isBiquoteLive||busy} onChange={e=>setLiveEnabled(e.target.checked)}/> Live candle (Biquote)</label><span className="badge">{liveStatusLabel}</span><strong>MODE: {activeMarketMode}</strong></div><p><a href="https://www.dukascopy.com/api/data/get/historical-data-export" rel="noreferrer" target="_blank">Sumber ekspor histori Dukascopy</a> (cek hak penggunaan dan cakupan, lalu impor file CSV).</p><div className="controls"><label>Arsip XAU/USD M1 1 tahun<select value={historyYear} onChange={e=>setHistoryYear(Number(e.target.value))} disabled={busy||researchBusy}><option value={2025}>2025</option><option value={2024}>2024</option><option value={2023}>2023</option><option value={2022}>2022</option><option value={2021}>2021</option></select></label><button className="primary" type="button" disabled={busy||researchBusy} onClick={()=>void loadAnnualGoldHistory()}>{historyLoading?"Mengunduh dan memvalidasi…":"Muat 1 tahun XAU/USD M1"}</button><button type="button" disabled={busy||researchBusy} onClick={()=>void loadData(undefined,{asset:"commodity",symbol:"XAU/USD",interval:"1min",provider:"biquote"})}>Aktifkan LIVE XAU/USD M1</button><span>{historyProgress}</span></div>
      {series?.provider==="sepaulresearch-ccby4"&&<p className="message"><strong>MODE HISTORI:</strong> Seluruh candle bersumber dari arsip tahun {series?.candles[0]?.date.slice(0,4)}; candle tidak berjalan real-time. Klik “Aktifkan LIVE XAU/USD M1” untuk berpindah ke Biquote; data historis tetap tersedia di sumber arsip.</p>}
      <small>Arsip Sepaul Research, lisensi <a href="https://github.com/sepaulresearch/market-datasets" target="_blank" rel="noreferrer">CC BY 4.0</a>. Sumber data historis OTC/CFD; bukan feed live. Download otomatis sekali lalu tersimpan dalam cache browser apabila tersedia. Backtest tetap memperhitungkan asumsi biaya transaksi.</small>
      <small>CSV: pilih simbol dan timeframe sebelum import. Timestamp tanpa zona dianggap UTC. Gunakan data yang Anda berhak gunakan. Candle live tidak masuk backtest.</small>
      {historyAudit&&<div className="message" role="status"><strong>Audit histori:</strong>{" "}
        {historyAudit.observations.toLocaleString("id-ID")} candle ·{" "}
        {historyAudit.spanDays.toFixed(1)} hari ·{" "}
        {historyAudit.first?.slice(0,10)} s.d. {historyAudit.last?.slice(0,10)} ·{" "}
        {historyAudit.duplicateTimestamps} duplikasi ·{" "}
        {historyAudit.outOfOrderTimestamps} timestamp tidak berurutan ·{" "}
        {historyAudit.missingIntervalsWithinSessions.toLocaleString("id-ID")} slot kosong terindikasi di sesi.
        <small> Perkiraan celah tidak menghitung kalender perdagangan spesifik; weekend dan hari libur bukan otomatis data hilang. Data satu tahun harus diverifikasi dari rentang, asal, dan kualitasnya.</small>
      </div>}
      </details>
      <div className="quote"><h1>{series?.symbol??symbol.toUpperCase()}</h1><strong>{fmt(displayLast?.close,series?.asset==="forex"?5:2)}</strong>{move!==null&&<span className={"priceChange "+(move>=0?"up":"down")}>{move>=0?"+":""}{fmt(move,series?.asset==="forex"?5:2)} ({movePct===null?"—":(movePct>=0?"+":"")+fmt(movePct)+"%"}) <small>vs prior close</small></span>}<small>{last?formatChartTimestamp(live.tickTime??last.date,chartTimezone,language,"full")+
         " · "+labels[series!.interval]+" · "+series?.provider:"Belum ada harga"}</small></div>
      <div className="controls"><label>{t("Grafik","Chart")}<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="candles">Candlestick</option><option value="line">Line</option><option value="bar">Bar</option><option value="area">Area</option></select></label><label className="inline"><input type="checkbox" checked={volume} onChange={e=>setVolume(e.target.checked)}/> {t("Volume","Volume")}</label><button onClick={()=>setTab("Indicators")}>{t("Indikator","Indicators")} ({selected.length})</button><button type="button" onClick={()=>setTab("Pine Editor")}>Pine Editor{pineProgram?" ✓":""}</button></div>
      <div className="ohlcStrip">{(["open","high","low","close"] as const).map((field,i)=><span key={field}><b>{"OHLC"[i]}</b> {fmt(displayLast?.[field],series?.asset==="forex"?5:2)}</span>)}<span className="ohlcLast">{displayLast?"LAST LOADED BAR":"WAITING FOR DATA"}</span></div>
      <details className="dataDetails terminalDraw"><summary>{t("Alat posisi & risk/reward","Position & risk/reward tools")}</summary>
      <TradeBoxControls box={tradeBox} lastClose={displayLast?.close??null} picking={pickTradePrice}
        onChange={v=>{setTradeBox(v);if(!v)setPickTradePrice(null)}} onPick={setPickTradePrice}/></details>
      {(pineProgram||runtimePine)&&<div className="pineActiveToolbar">
        <span>◈ {pineProgram?.name??runtimePine?.name}
          {runtimePine&&<small> · Pine eksperimen {runtimePine.observations} bar
            {" · "}{runtimePine.drawings.labels.length} label
            {" · "}{runtimePine.drawings.boxes.length} box
            {" · "}{runtimePine.drawings.lines.length} garis
            {" · "}{runtimePine.drawings.trades.length} transaksi</small>}
        </span>
        <button type="button" onClick={()=>setPineSettingsOpen(true)} title="Pengaturan indikator">
          ⚙ {t("Pengaturan","Settings")}
        </button>
        <button type="button" onClick={()=>savePine(pineSource,pineInputValues,pineStyleOverrides)}>Simpan indikator</button>
        <button type="button" onClick={()=>{setPineActive(false);setPineProgram(null);setRuntimePine(null);
          setRuntimeWindowKey("");setPineMessage("");}} title="Hapus indikator">✕</button>
      </div>}
      {libraryMessage&&<p className="message">{libraryMessage}</p>}
      {!!currentRuntime?.warnings?.length&&<details className="dataDetails"><summary>Catatan kompatibilitas Pine ({currentRuntime.warnings.length})</summary>{currentRuntime.warnings.map((v,i)=><p key={i}>{v}</p>)}</details>}
      {matchingScalping&&pineActive&&<details className="dataDetails"><summary>Perbandingan parameter dengan TradingView</summary>
        <p>Preset hanya berdasarkan nilai yang terlihat pada screenshot TradingView 2 Des 2026. Sumber OHLC dan filter lain masih harus sama.</p>
        <div className="tableWrap"><table><thead><tr><th>Input</th><th>NTP</th><th>TradingView (screenshot)</th></tr></thead><tbody>{Object.entries(screenshotPreset).map(([key,target])=>{const field=comparisonInputs.find(p=>p.key===key);const actual=pineInputValues[key]??field?.defaultValue;return <tr key={key}><td>{field?.title??key}</td><td>{String(actual)}{actual!==target?" ≠":""}</td><td>{target}</td></tr>})}</tbody></table></div>
        <button type="button" disabled={pineRunning} onClick={()=>void applyPineSettings({source:pineSource,inputs:{...pineInputValues,...screenshotPreset},styles:pineStyleOverrides})}>Samakan parameter yang terlihat di TradingView</button>
        <p className="subtleDataNote">Provider: {series?.provider??"—"} · {candles.length} candle terkonfirmasi · {candles[0]?.date??"—"} s.d. {candles.at(-1)?.date??"—"}. TradingView OANDA harus dibandingkan dengan OHLC OANDA yang sama (impor CSV pada Data & Riwayat). Tidak mengubah kode Pine asli.</p>
      </details>}
      {pineMessage&&<p className="message">{pineMessage}</p>}
      <Chart candles={candles} traces={overlay} kind={kind} dark={dark} volume={volume}
        live={liveEnabled&&isBiquoteLive?live.candle:undefined}
        timezone={chartTimezone} language={language}
        interval={series?.interval??timeframe} liveTickTime={live.tickTime} liveStatus={live.state}
        pineSignals={currentRuntime?.signals}
        pineDrawings={combinedDrawings}
        layoutKey={series?series.asset+":"+series.symbol+":"+series.interval+":"+series.provider:undefined}
        liveTickAgeMs={live.tickAgeAtReceiveMs}
        tradeBox={tradeBox} pickPriceEnabled={pickTradePrice!==null} onPickPrice={useClickedTradePrice}
        onTradePriceChange={(field,price)=>setTradeBox(v=>{
          if(!v)return v;
          try{return moveTradePrice(v,field,price)}catch{return v}
        })}/>{allCandles.length>2500&&<div className="controls">
        <button type="button" onClick={()=>setViewOffset(v=>Math.min(allCandles.length-2500,v+2500))} disabled={chartStart===0}>← 2.500 candle sebelumnya</button>
        <button type="button" onClick={()=>setViewOffset(v=>Math.max(0,v-2500))} disabled={viewOffset===0}>2.500 candle berikutnya →</button>
        <button type="button" onClick={()=>setViewOffset(0)} disabled={viewOffset===0}>Ke candle terbaru</button>
        <label>Ke tanggal<input type="date" value={chartJumpDate} min={allCandles[0]?.date.slice(0,10)} max={allCandles.at(-1)?.date.slice(0,10)} onChange={e=>jumpToChartDate(e.target.value)}/></label><span>Jendela {chartStart+1}–{chartEnd} dari {allCandles.length.toLocaleString("id-ID")} · {candles[0]?.date.slice(0,16)} s.d. {candles.at(-1)?.date.slice(0,16)}</span>
      </div>}
      <small className="subtleDataNote">{t("Geser grafik atau gunakan +/− untuk zoom. Backtest memakai semua candle yang dipilih.","Pan chart or use +/− to zoom. Backtests use all selected candles.")}</small>
      {currentRuntime&&!/\boverlay\s*=\s*true\b/.test(pineSource)&&
        extendedPineLines.length>0&&<div><h3>{currentRuntime.name}</h3>
          <Chart candles={candles} traces={extendedPineLines} oscillator dark={dark}
            timezone={chartTimezone} language={language}/>
        </div>}
      {oscillators.map(o=><div key={o.id}><h3>{o.id}</h3><Chart candles={candles} traces={Object.entries(o.lines).map(([name,values])=>({name,values,color:indicatorColors[o.id]}))} oscillator dark={dark} timezone={chartTimezone} language={language}/></div>)}
      {pineProgram&&!pineProgram.overlay&&pineLines.length>0&&<div><h3>Pine: {pineProgram.name}</h3><Chart candles={candles} traces={pineLines} oscillator dark={dark} timezone={chartTimezone} language={language}/></div>}
      <small className="attributionNote">TradingView Lightweight Charts™</small></>}
      {tab==="Indicators"&&<>
        <div className="sectionTitleRow">
          <div><h1>{t("Indikator","Indicators")}</h1>
            <small>{t("Klik untuk mengaktifkan. Sesuaikan setiap indikator secara manual.",
                      "Enable indicators and customize each independently.")}</small></div>
          <button className="primary" onClick={()=>setTab("Market & Chart")}>
            {t("Lihat Grafik","View Chart")}
          </button>
        </div>
        <div className="indicatorCard" style={{marginBottom:12}}><strong>NHC Scalping V1.3 — Equity Stability Engine</strong><p>{t("Native ESE · 100 pohon HGB · SL 500 / TP 750 · 6 sesi WIB. Tidak perlu impor Pine.","Native ESE · 100 HGB trees · SL 500 / TP 750 · six WIB sessions. No Pine import required.")}</p><button type="button" className="primary" onClick={()=>setTab("NHC ESE")}>{t("Terapkan / Lihat grafik ESE","Apply / View ESE chart")}</button></div>
        {libraryMessage&&<p className="message">{libraryMessage}</p>}
        {library.length>0&&<section className="tradeBoxPanel"><h3>Indikator tersimpan ({library.length})</h3>{library.map(v=><div key={v.id} className="controls"><strong>{v.name}</strong><button onClick={()=>{if(v.kind==="builtin"){setSelected(old=>old.includes(v.indicator)?old:[...old,v.indicator]);setIndicatorPeriods(old=>({...old,[v.indicator]:v.period}));setIndicatorColors(old=>({...old,[v.indicator]:v.color}));setTab("Market & Chart")}else{setPineActive(true);setPineProgram(null);setRuntimePine(null);setRuntimeWindowKey("");restoredPineKey.current="";void applyPineSettings(v);setTab("Market & Chart")}}}>Terapkan</button><button onClick={()=>{const next=library.filter(x=>x.id!==v.id);try{localStorage.setItem(LIBRARY_KEY,JSON.stringify(next));setLibrary(next)}catch{setLibraryMessage("Gagal menyimpan perubahan")}}}>Hapus</button></div>)}</section>}
        <div className="cards">
          {registry.map(([id,name])=>{
            const fixed=["MACD","ICHIMOKU","SAR","OBV","VWAP"].includes(id);
            return <div key={id} className="indicatorCard">
              <label className="inline"><input type="checkbox" checked={selected.includes(id)}
                onChange={e=>setSelected(v=>e.target.checked?[...v,id]:v.filter(x=>x!==id))}/>
                <strong>{id}</strong><span>{name}</span>
              </label>
              <div className="indicatorSettings">
                {!fixed&&<label>{t("Periode","Period")}<input type="number" min="2" max="200"
                  value={indicatorPeriods[id]??period}
                  onChange={e=>{const n=Math.floor(Number(e.target.value));
                    if(Number.isInteger(n)&&n>=2&&n<=200)setIndicatorPeriods(v=>({...v,[id]:n}));
                  }}/>
                </label>}
                <label>{t("Warna","Color")}<input type="color"
                  value={indicatorColors[id]??"#38bdf8"}
                  onChange={e=>setIndicatorColors(v=>({...v,[id]:e.target.value}))}/></label>
              </div>
              <button type="button" onClick={()=>saveIndicator({id:crypto.randomUUID(),kind:"builtin",name:id+" · "+(indicatorPeriods[id]??period),indicator:id,period:indicatorPeriods[id]??period,color:indicatorColors[id]??"#38bdf8",created:new Date().toISOString()})}>Simpan indikator</button>
            </div>;
          })}
        </div>
        <small>{t("Indikator volume membutuhkan data volume. Parameter MACD, Ichimoku, dan SAR masih memakai nilai baku.",
                    "Volume indicators require volume data. MACD, Ichimoku, and SAR use fixed internal defaults.")}</small>
      </>}
      {tab==="Pine Editor"&&<><PineEditor candles={candles} program={pineProgram} overrides={pineOverrides}
        activeSource={pineSource} activeInputs={pineInputValues} activeStyles={pineStyleOverrides}
        onSaveIndicator={savePine}
        onSourceApplied={(source,inputs)=>{setPineSource(source);setPineInputValues(inputs)}}
        onRuntimeApply={(source,result,inputs,styles)=>{
          setPineSource(source);setPineInputValues(inputs);
          setRuntimePine(result);setRuntimeWindowKey(pineWindowKey);setPineProgram(null);
          setPineStyleOverrides(styles);setPineActive(true);
        }}
        onRuntimeClear={()=>{setPineActive(false);setRuntimePine(null);setRuntimeWindowKey("")}}
        onApply={program=>{
          setPineProgram(program);setPineActive(true);setRuntimePine(null);setRuntimeWindowKey("");
          setPineOverrides(Object.fromEntries(program.inputs.map(i=>[i.key,i.value])))
        }}
        onReset={()=>{setPineActive(false);setPineProgram(null);setPineOverrides({})}}
        onInputChange={(key,value)=>{setPineOverrides(prev=>({...prev,[key]:value}));setPineInputValues(prev=>({...prev,[key]:value}))}}
        onPlotStyleChange={(index,style)=>setPineProgram(current=>current?{
          ...current,
          plots:current.plots.map((plot,i)=>i===index?{
            ...plot,
            ...(style.color&&/^#[a-f0-9]{6}$/i.test(style.color)?{color:style.color}:{}),
            ...(style.width&&Number.isInteger(style.width)&&style.width>=1&&style.width<=4?{width:style.width}:{})
          }:plot)
        }:null)}/>
        <button className="primary" type="button" onClick={()=>setTab("Market & Chart")}>Lihat hasil pada chart</button></>}
      {tab==="Custom Lab"&&<><h1>Custom Indicator Lab</h1><p>Formula deklaratif aman, tanpa eksekusi JavaScript atau Pine Script mentah. Pine Script memerlukan konversi dan validasi manual oleh ChatGPT.</p><label>Nama<input value={customName} onChange={e=>setCustomName(e.target.value)}/></label><textarea rows={8} value={formula} onChange={e=>setFormula(e.target.value)}/><label>Import file JSON<input type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];if(f){if(f.size>20000){setLabMessage("File terlalu besar");return}setFormula(await f.text())}}}/></label><p>Operator: sma, ema, add, sub, mul, div; field: open, high, low, close, volume; constant. Batas kompleksitas diterapkan.</p><div className="controls"><button onClick={()=>applyFormula()}>Validasi & hitung</button><button className="primary" onClick={()=>applyFormula(true)}>Setujui & simpan versi</button></div><p className="message">{labMessage}</p>{diagnosis&&<div className="metrics"><div>Prefix stability <strong>{diagnosis.prefixStability}</strong></div><div>Valid outputs <strong>{diagnosis.validOutputs}</strong></div><div>Warm-up / missing <strong>{diagnosis.warmupOrMissing}</strong></div></div>}{diagnosis&&<p>Profitability: NOT TESTED — belum ada aturan entry/exit. {diagnosis.claim}</p>}</>}
      {tab==="Backtesting"&&<>
        <div className="sectionTitleRow">
          <div><h1>{t("Backtest Indikator","Indicator Backtesting")}</h1>
            <small>{series?series.symbol+" · "+labels[series.interval]+" · "+
              researchCandles.length.toLocaleString("id-ID")+" candles":t("Pilih data pada tab Grafik","Load data in Chart tab")}</small>
          </div>
          <span className="modeChip">{t("SIMULASI","SIMULATION")}</span>
        </div>
        <SignalValidation active={pineActive?{source:pineSource,inputs:pineInputValues}:undefined} library={library}/>
        <SavedBacktest candles={researchCandles} library={library} formulas={versions} periods={indicatorPeriods}
          activePine={pineActive?{source:pineSource,inputs:pineInputValues}:undefined} language={language} symbol={series?.symbol}
          config={{rule,direction,fast,slow,period,allocationPct:allocation,stopPct:stop,targetPct:target,feeBps:fee,spreadBps:spread,slippageBps:slippage}}/>
        <div className="backtestCore">
          <div className="settingsGrid">
            <label>{t("Strategi Indikator","Indicator Strategy")}
              <select value={rule} onChange={e=>{
                setRule(e.target.value as StrategyConfig["rule"]);setAdvanced(null);
              }}>
                {indicatorRules.map(opt=><option key={opt.id} value={opt.id}>
                  {language==="id"?opt.idLabel:opt.enLabel}</option>)}
              </select>
            </label>
            <label>{t("Arah","Direction")}
              <select value={direction} onChange={e=>setDirection(e.target.value as StrategyConfig["direction"])}>
                <option value="LONG">LONG</option><option value="SHORT">SHORT</option>
                <option value="BOTH">{t("Keduanya","Both")}</option>
              </select>
            </label>
            {(rule==="SMA_CROSS"||rule==="EMA_CROSS")&&<>
              <label>{t("Periode Cepat","Fast Period")}
                <input type="number" min="2" max="199" value={fast} onChange={e=>setFast(Number(e.target.value))}/>
              </label>
              <label>{t("Periode Lambat","Slow Period")}
                <input type="number" min="3" max="200" value={slow} onChange={e=>setSlow(Number(e.target.value))}/>
              </label>
            </>}
            {(rule==="RSI_REVERSAL"||rule==="BB_REVERSION"||rule==="SUPERTREND_FLIP")&&
              <label>{t("Periode Indikator","Indicator Period")}
                <input type="number" min="2" max="200" value={period} onChange={e=>setPeriod(Number(e.target.value))}/>
              </label>}
            <label>{t("Ukuran Posisi (%)","Position Size (%)")}
              <input type="number" min="1" max="100" value={allocation}
                onChange={e=>setAllocation(Number(e.target.value))}/>
            </label>
          </div>
          <p className="subtleDataNote">
            {indicatorRules.find(opt=>opt.id===rule)?.description}.
            {" "}{t("Sinyal setelah candle tutup; eksekusi pada pembukaan candle berikutnya.",
             "Signals on candle close; orders simulated at the next open.")}
          </p>
          <div className="controls">
            <label>{t("Dari Tanggal","From Date")}
              <input type="date" disabled={researchBusy} value={startDate}
                onChange={e=>{setStartDate(e.target.value);setResult(null);setAdvanced(null);setOptim(null);setWalk(null)}}/>
            </label>
            <label>{t("Sampai Tanggal","To Date")}
              <input type="date" disabled={researchBusy} value={endDate}
                onChange={e=>{setEndDate(e.target.value);setResult(null);setAdvanced(null);setOptim(null);setWalk(null)}}/>
            </label>
            <button className="primary" type="button" disabled={!series||researchBusy||researchCandles.length<35}
              onClick={runAdvancedTest}>
              {researchBusy?t("Menghitung…","Calculating…"):t("Jalankan Backtest","Run Backtest")}
            </button>
          </div>
          <details className="dataDetails">
            <summary>{t("Biaya, Stop Loss & Take Profit","Costs, Stop Loss & Take Profit")}</summary>
            <div className="settingsGrid">
              <label>{t("Komisi (bps)","Commission (bps)")}
                <input type="number" min="0" max="1000" value={fee} onChange={e=>setFee(Number(e.target.value))}/>
              </label>
              <label>{t("Spread (bps)","Spread (bps)")}
                <input type="number" min="0" max="1000" value={spread} onChange={e=>setSpread(Number(e.target.value))}/>
              </label>
              <label>{t("Slippage (bps)","Slippage (bps)")}
                <input type="number" min="0" max="1000" value={slippage} onChange={e=>setSlippage(Number(e.target.value))}/>
              </label>
              <label>{t("Stop Loss (%)","Stop Loss (%)")}
                <input type="number" min="0" max="50" value={stop} onChange={e=>setStop(Number(e.target.value))}/>
              </label>
              <label>{t("Take Profit (%)","Take Profit (%)")}
                <input type="number" min="0" max="99" value={target} onChange={e=>setTarget(Number(e.target.value))}/>
              </label>
            </div>
          </details>
          {strategyMessage&&<p className="message" role="status">{strategyMessage}</p>}
          {advanced&&<>
            <div className="metrics">
              <div>{t("Imbal Hasil","Return")}<strong>{fmt(advanced.returnPct)}%</strong></div>
              <div>{t("Drawdown Maks.","Max Drawdown")}<strong>{fmt(advanced.maxDrawdownPct)}%</strong></div>
              <div>{t("Transaksi Ditutup","Closed Trades")}<strong>{advanced.closedTrades}</strong></div>
              <div>{t("Tingkat Kemenangan","Win Rate")}<strong>{fmt(advanced.winRatePct)}%</strong></div>
              <div>Profit Factor<strong>{fmt(advanced.profitFactor)}</strong></div>
            </div>
            <h3>{t("Kurva Ekuitas","Equity Curve")}</h3>
            <Chart {...equityChart(advanced.equity)} oscillator dark={dark}
              timezone={chartTimezone} language={language}/>
            <details className="dataDetails">
              <summary>{t("Riwayat Transaksi","Trade History")} ({advanced.trades.length})</summary>
              <div className="tableWrap"><table>
                <thead><tr><th>{t("Arah","Side")}</th><th>Entry</th><th>Exit</th>
                  <th>P&amp;L</th><th>{t("Alasan","Reason")}</th></tr></thead>
                <tbody>{advanced.trades.slice(-100).map((trade,i)=><tr key={i}>
                  <td>{trade.side}</td><td>{trade.entryDate}</td><td>{trade.exitDate}</td>
                  <td>{fmt(trade.pnl)}</td><td>{trade.reason}</td>
                </tr>)}</tbody>
              </table></div>
            </details>
            <small className="subtleDataNote">{advanced.assumptions} •
              {t(" Simulasi, bukan saran investasi."," Simulation, not investment advice.")}</small>
          </>}
        </div>
        <details className="dataDetails legacyBacktest">
          <summary>{t("Backtest SMA sederhana (model lama)","Simple SMA Backtest (legacy)")}</summary>
          <div className="controls">
            <label>Fast<input type="number" min="2" max="199" value={fast} onChange={e=>setFast(Number(e.target.value))}/></label>
            <label>Slow<input type="number" min="3" max="200" value={slow} onChange={e=>setSlow(Number(e.target.value))}/></label>
            <button type="button" onClick={runBacktest} disabled={!series||researchBusy}>{t("Jalankan SMA","Run SMA")}</button>
          </div>
          {result&&<>{summary(result)}
            <Chart {...equityChart(result.equity)} oscillator dark={dark}
              timezone={chartTimezone} language={language}/>
            <small>{metrics(result,researchCandles).assumptions}</small>
          </>}
        </details>
      </>}
      {tab==="Optimization"&&<><h1>Optimization Lab</h1><p>Empat kandidat SMA; pemilihan hanya berdasarkan data training 70%, lalu evaluasi pada holdout 30% yang tidak digunakan untuk seleksi. Walk-forward menggunakan jendela train/test kronologis yang menyesuaikan ukuran dataset.</p><div className="controls"><button className="primary" disabled={!series||series.interval!=="1d"} onClick={optimize}>Jalankan holdout</button><button disabled={!series||series.interval!=="1d"} onClick={runWalk}>Walk-forward</button></div><p className="message">{strategyMessage}</p>{optim&&<><p>Split {optim.splitDate} · Train {optim.trainObservations} · Holdout {optim.testObservations}</p><h3>Candidate {optim.candidate.fast}/{optim.candidate.slow}</h3>{summary(optim.candidate)}<h3>Baseline {optim.baseline.fast}/{optim.baseline.slow}</h3>{summary(optim.baseline)}<p>APPROVAL REQUIRED — hasil tidak diterapkan otomatis. Kinerja historis bukan jaminan masa depan.</p></>}{walk&&<><h3>Walk-forward: {walk.folds.length} folds</h3><div className="metrics"><div>Candidate mean <strong>{fmt(walk.candidateMeanPct)}%</strong></div><div>Baseline mean <strong>{fmt(walk.baselineMeanPct)}%</strong></div></div><div className="tableWrap"><table><thead><tr><th>Train</th><th>Test</th><th>Parameters</th><th>Candidate</th><th>Baseline</th></tr></thead><tbody>{walk.folds.map((v,i)=><tr key={i}><td>{v.trainingStart} – {v.trainingEnd}</td><td>{v.testStart} – {v.testEnd}</td><td>{v.fast}/{v.slow}</td><td>{fmt(v.candidateReturnPct)}%</td><td>{fmt(v.baselineReturnPct)}%</td></tr>)}</tbody></table></div><p>{walk.limitation} • APPROVAL REQUIRED</p></>}</>}
      {tab==="Alerts"&&<><h1>Alerts Center</h1><CloudMonitor dark={dark}/><div className="tradeBoxPanel"><h3>Format Notifikasi NTP</h3><p>Notifikasi di layar akan tampil otomatis untuk sinyal simulasi baru yang lolos validasi. Uji format tidak membuat transaksi atau mengirim email.</p><button type="button" className="primary" onClick={()=>setShowSignalTest(true)}>Uji contoh notifikasi BUY</button></div><ESELivePanel view={eseLive}/><div className="metrics"><div>Server email<strong>{alertHealth?alertHealth.emailConfigured?"CONFIGURED":"NOT CONNECTED":"UNVERIFIED"}</strong></div><div>Live monitor<strong>{alertHealth?.monitorActive?"ACTIVE":"NOT ACTIVE"}</strong></div><div>Email API acceptance<strong>{alertHealth?.deliveryVerified?"VERIFIED":"UNVERIFIED"}</strong></div></div><div className="tradeBoxPanel"><h3>NTP Signal Alert Engine — Email</h3><p>Pengiriman uji melalui ChatGPT Gmail bukan koneksi pengiriman server NTP. Monitor browser berjalan dalam mode simulasi; pengiriman email otomatis dan monitor cloud belum aktif.</p><a href="/api/nhc-ese/email-status" target="_blank" rel="noreferrer">Periksa kesiapan konfigurasi email</a></div><p>Evaluasi berdasarkan candle terakhir yang sudah dimuat, bukan monitoring real-time atau notifikasi terjadwal.</p><div className="controls"><label>Condition<select value={alertType} onChange={e=>setAlertType(e.target.value as "above"|"below")}><option value="above">Close above</option><option value="below">Close below</option></select></label><label>Price<input type="number" min="0" step="any" value={alertPrice} onChange={e=>setAlertPrice(e.target.value)}/></label><button className="primary" disabled={!last} onClick={()=>{const p=Number(alertPrice);if(!last||!Number.isFinite(p)||p<=0){setAlertReport("Invalid threshold");return}const hit=alertType==="above"?last.close>p:last.close<p;setAlertReport((hit?"TRIGGERED":"NOT TRIGGERED")+" • "+last.date+" • "+series?.symbol)}}>Check condition</button></div><p>{alertReport}</p></>}{tab==="Research Reports"&&<><h1>Research Reports</h1><p>Ekspor hasil yang benar-benar dihitung beserta tanggal, sumber, biaya dan status persetujuan. Tidak ada pengiriman data eksternal.</p><button className="primary" disabled={!series||(!result&&!advanced&&!optim&&!walk)} onClick={exportReport}>Download JSON report</button></>}{tab==="System Settings"&&<><h1>System Settings</h1><div className="cards"><article>Preview authentication<p>Vercel Authentication</p></article><article>Market provider<p>{series?"CONNECTED (last request)":"NOT CONNECTED"}</p></article><article>Historical Storage 4.0<p>{historyCatalog.length} dataset lokal · cloud NOT CONNECTED</p></article><article>Direct OpenAI API<p>NOT CONNECTED</p></article><article>ChatGPT research connector<p>Read-only research endpoints prepared and tested</p></article><article>Live trading<p>DISABLED</p></article></div><small>Production release requires independent owner authentication, provider credentials and approval.</small></>}{tab==="Version History"&&<><h1>Version History</h1><p>Versi formula tidak ditimpa. Penyimpanan lokal untuk Preview, belum database cloud.</p>{versions.map((v,i)=><article key={v.id}><strong>{v.name} · v{i+1}</strong><p>{new Date(v.created).toLocaleString("id-ID")}</p><button onClick={()=>{setFormula(v.formula);setCustomName(v.name);setTab("Custom Lab")}}>Buka versi</button></article>)}{!versions.length&&<p>Belum ada versi tersimpan.</p>}</>}
    </section>
    <aside className="watchSidebar terminalInspector">
      <div className="sidebarHeading"><h3>WATCHLIST</h3><span className="watchCount">{watch.length}</span></div>
      <div className="watchHead"><span>SYMBOL</span><span>LAST / Δ</span></div>
      {watch.length===0&&<p className="watchEmpty">{t("Klik ☆ di grafik untuk menambah favorit.","Star a symbol to add a favorite.")}</p>}
      <div className="watchItems">{watch.map(key=>{const [a,s,x]=key.split(":");const current=series?.asset===a&&series?.symbol===s&&(series.exchange??"")===(x??"");return <div className={"watchItem"+(current?" current":"")} key={key}><button type="button" className="watchSymbol" onClick={()=>pickStarred(key)}><b>{s}</b><span className="watchPrice">{current?fmt(displayLast?.close,series?.asset==="forex"?5:2):"—"}<small className={current&&movePct!==null?(movePct>=0?"up":"down"):""}>{current&&movePct!==null?fmt(movePct)+"%":"—"}</small></span></button><button type="button" className="watchRemove" title="Remove favorite" onClick={()=>setWatch(old=>old.filter(x=>x!==key))}>★</button></div>})}</div>
      <div className="watchHint">{t("Harga hanya untuk instrumen yang dimuat; Δ terhadap penutupan candle sebelumnya.","Quotes only for loaded instrument; Δ vs prior candle close.")}</div>
      <div className="inspectorSection"><h3>INSTRUMENT</h3><strong className="inspectorSymbol">{series?.symbol??symbol.toUpperCase()}</strong><div className="inspectorQuote">{fmt(displayLast?.close,series?.asset==="forex"?5:2)}</div><dl><dt>Timeframe</dt><dd>{labels[series?.interval??timeframe]}</dd><dt>Provider</dt><dd>{series?.provider??"—"}</dd><dt>Confirmed bars</dt><dd>{allCandles.length.toLocaleString("id-ID")}</dd><dt>Feed</dt><dd>{feedActive?"LIVE":series?liveStatusLabel:"—"}</dd></dl></div>
      <div className="inspectorSection"><h3>ACTIVE INDICATORS</h3><div className="indicatorPills">{selected.map(id=><button type="button" key={id} title={"Disable "+id} onClick={()=>setSelected(v=>v.filter(n=>n!==id))}><i style={{background:indicatorColors[id]??"#5baafc"}}/>{id} {indicatorPeriods[id]??period} ×</button>)}{pineActive&&<span className="pill">Pine</span>}{!selected.length&&!pineActive&&<small>—</small>}</div><button type="button" className="inspectorAction" onClick={()=>setTab("Indicators")}>＋ {t("Kelola indikator","Manage indicators")}</button></div>
      <div className="inspectorSection"><h3>NHC ESE · V1.3</h3><ESELivePanel view={eseLive} compact/><button type="button" className="primary inspectorAction" onClick={()=>setTab("NHC ESE")}>{t("Buka analisis ESE","Open ESE analysis")}</button></div>
      <div className="inspectorSection"><h3>RESEARCH & ALERTS</h3><button type="button" className="inspectorAction" onClick={()=>setTab("Backtesting")}>↶ Backtesting</button><button type="button" className="inspectorAction" onClick={()=>setTab("Alerts")}>◉ Alerts Center</button></div>
    </aside></div></div>
    {pineSettingsOpen&&<PineSettingsDialog source={pineSource}
      initialInputs={pineInputValues} initialStyles={pineStyleOverrides}
      plots={runtimePine?runtimePine.plots.map(p=>({name:p.name,color:p.color,width:p.width})):
        pineProgram?pineProgram.plots.map(p=>({name:p.title,color:p.color,width:p.width})):[]}
      onClose={()=>setPineSettingsOpen(false)} onApply={value=>void applyPineSettings(value)}
      isRunning={pineRunning}/>}
    <SignalNoticeCenter view={eseLive} showTest={showSignalTest} closeTest={()=>setShowSignalTest(false)}/>
    <footer className="terminalFooter"><span>NTP 5.3 · PREVIEW</span><span>{series?.symbol??symbol} · {labels[series?.interval??timeframe]} · {chartTimezone}</span><span> {t("Hanya riset dan simulasi. Tidak mengeksekusi transaksi.","Research and simulation only. No live orders.")}</span></footer>
  </main>
}
