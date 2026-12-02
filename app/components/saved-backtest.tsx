"use client";
import {useEffect,useState,useRef} from "react";
import {registry,indicator,type IndicatorId} from "../../lib/indicators/engine";
import type {Candle} from "../../lib/market/types";
import type {StrategyConfig} from "../../lib/strategy/advanced";
import type {SavedIndicator} from "../../lib/indicators/saved-library";
import type {runSavedBacktest,TestSource,PlotRule} from "../../lib/strategy/plot-backtest";
type Props={candles:Candle[];library:SavedIndicator[];formulas:{id:string;name:string;formula:string}[];periods:Partial<Record<IndicatorId,number>>;config:StrategyConfig;activePine?:{source:string;inputs:Record<string,number|string|boolean>};language:"id"|"en"};
type Outcome=ReturnType<typeof runSavedBacktest>;
const fmt=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":n.toLocaleString("id-ID",{maximumFractionDigits:2});
const KEY="ntp-saved-backtest-v1";
export default function SavedBacktest({candles,library,formulas,periods,config,activePine,language}:Props){
 const [choice,setChoice]=useState("native:SMA"),[plot,setPlot]=useState(""),[comparison,setComparison]=useState<PlotRule["comparison"]>("price"),[threshold,setThreshold]=useState(50),[invert,setInvert]=useState(false),[capital,setCapital]=useState(10000);
 const [ready,setReady]=useState(false),[running,setRunning]=useState(false),[error,setError]=useState(""),[outcome,setOutcome]=useState<Outcome|null>(null);
 const workerRef=useRef<Worker|null>(null),timerRef=useRef<number|undefined>(undefined);
 useEffect(()=>{try{const x=JSON.parse(localStorage.getItem(KEY)||"null");if(x){setChoice(x.choice||"native:SMA");setPlot(x.plot||"");setComparison(x.comparison==="threshold"?"threshold":"price");setThreshold(Number.isFinite(x.threshold)?x.threshold:50);setInvert(x.invert===true);setCapital(Number.isFinite(x.capital)&&x.capital>0?x.capital:10000)}}catch{}setReady(true);return()=>{workerRef.current?.terminate();window.clearTimeout(timerRef.current)}},[]);
 useEffect(()=>{if(ready)try{localStorage.setItem(KEY,JSON.stringify({choice,plot,comparison,threshold,invert,capital}))}catch{}},[ready,choice,plot,comparison,threshold,invert,capital]);
 useEffect(()=>{setOutcome(null);setError("")},[candles,choice,plot,comparison,threshold,invert,capital,JSON.stringify(config)]);
 const saved=library.find(x=>choice==="saved:"+x.id);
 const formula=formulas.find(x=>choice==="formula:"+x.id);
 let source:TestSource|undefined;
 if(choice.startsWith("native:")){
  const id=choice.slice(7) as IndicatorId;
  if(registry.some(x=>x[0]===id))source={kind:"builtin",indicator:id,period:periods[id]??14};
 }else if(saved?.kind==="builtin")source={kind:"builtin",indicator:saved.indicator,period:saved.period};
 else if(saved?.kind==="pine")source={kind:"pine",source:saved.source,inputs:saved.inputs};
 else if(formula)source={kind:"formula",formula:formula.formula};
 else if(choice==="active"&&activePine)source={kind:"pine",...activePine};
 const strategy=source?.kind==="pine"&&/^\s*strategy\s*\(/m.test(source.source);
 const nativePlots=source?.kind==="builtin"?Object.keys(indicator(source.indicator,[],source.period).lines):[];
 function run(){
  if(!source||running||candles.length<35)return;
  setRunning(true);setError("");setOutcome(null);
  const worker=new Worker(new URL("./saved-backtest.worker.ts",import.meta.url));
  workerRef.current=worker;
  const finish=()=>{worker.terminate();workerRef.current=null;window.clearTimeout(timerRef.current);setRunning(false)};
  timerRef.current=window.setTimeout(()=>{finish();setError("Batas waktu pengujian tercapai; tidak ada hasil pengganti.")},120000);
  worker.onmessage=e=>{finish();if(e.data.ok)setOutcome(e.data.result);else setError(e.data.error)};
  worker.onerror=()=>{finish();setError("Backtest worker gagal.")};
  worker.postMessage([candles,source,config,{plot,comparison,threshold,invert},capital]);
 }
 const t=(id:string,en:string)=>language==="id"?id:en;
 if(!ready)return <section className="backtestCore"><p className="subtleDataNote">Memulihkan pengaturan Backtesting…</p></section>;
 return <section className="backtestCore">
  <h3>{t("Semua indikator & strategi tersimpan","All indicators & saved strategies")}</h3>
  <div className="settingsGrid">
   <label>{t("Pilih indikator / strategi","Select indicator / strategy")}<select aria-label="Saved backtest indicator" value={choice} disabled={running} onChange={e=>{setChoice(e.target.value);setPlot("")}}>
    <optgroup label="Indikator bawaan">{registry.map(([id,name])=><option key={id} value={"native:"+id}>{id} — {name}</option>)}</optgroup>
    <optgroup label="Indikator tersimpan">{library.map(v=><option key={v.id} value={"saved:"+v.id}>{v.name}</option>)}</optgroup>
    {activePine&&<option value="active">Pine aktif pada grafik</option>}
    {formulas.length>0&&<optgroup label="Formula custom">{formulas.map(v=><option key={v.id} value={"formula:"+v.id}>{v.name}</option>)}</optgroup>}
   </select></label>
   {!strategy&&<>
    <label>{t("Plot yang diuji","Plot to test")}{nativePlots.length?<select value={plot} onChange={e=>setPlot(e.target.value)} disabled={running}><option value="">Plot pertama ({nativePlots[0]})</option>{nativePlots.map(p=><option key={p}>{p}</option>)}</select>:<input value={plot} placeholder="Kosong = plot pertama" onChange={e=>setPlot(e.target.value)} disabled={running}/>}</label>
    <label>{t("Aturan sinyal","Signal rule")}<select value={comparison} onChange={e=>setComparison(e.target.value as PlotRule["comparison"])} disabled={running}><option value="price">Harga melintasi plot</option><option value="threshold">Plot melintasi ambang</option></select></label>
    {comparison==="threshold"&&<label>Ambang<input type="number" step="any" value={threshold} onChange={e=>setThreshold(Number(e.target.value))} disabled={running}/></label>}
    <label><input type="checkbox" checked={invert} onChange={e=>setInvert(e.target.checked)} disabled={running}/> Balik BUY / SELL</label>
    <label>Modal awal<input type="number" min="1" value={capital} onChange={e=>setCapital(Number(e.target.value))} disabled={running}/></label>
   </>}
  </div>
  <p className="subtleDataNote">{strategy?"Strategi Pine memakai aturan dan properti asli skrip dalam runtime eksperimental, maksimal 5.000 candle. Bukan kesetaraan TradingView.":"Indikator bukan strategi otomatis: aturan cross yang dipilih menghasilkan BUY ketika melintas naik, SELL ketika turun (opsional dibalik). Eksekusi open candle berikutnya; biaya, arah, TP/SL memakai pengaturan Backtesting di bawah."}</p>
  <button className="primary" disabled={!source||candles.length<35||running} onClick={run}>{running?"Menghitung…":"Backtest indikator terpilih"}</button>
  <small> {candles.length.toLocaleString("id-ID")} candle dalam rentang terpilih</small>
  {error&&<p className="message" role="alert">{error}</p>}
  {outcome?.kind==="indicator"&&<><p>Plot: {outcome.plot} · {outcome.result.observations} candle</p><div className="metrics"><div>Return<strong>{fmt(outcome.result.returnPct)}%</strong></div><div>Closed trades<strong>{outcome.result.closedTrades}</strong></div><div>Win rate<strong>{fmt(outcome.result.winRatePct)}%</strong></div><div>Max DD<strong>{fmt(outcome.result.maxDrawdownPct)}%</strong></div><div>Profit factor<strong>{fmt(outcome.result.profitFactor)}</strong></div></div><details className="dataDetails"><summary>Riwayat transaksi ({outcome.result.trades.length})</summary><div className="tableWrap"><table><thead><tr><th>Side</th><th>Entry</th><th>Exit</th><th>P/L</th></tr></thead><tbody>{outcome.result.trades.slice(-100).map((v,i)=><tr key={i}><td>{v.side}</td><td>{v.entryDate}</td><td>{v.exitDate}</td><td>{fmt(v.pnl)}</td></tr>)}</tbody></table></div></details></>}
  {outcome?.kind==="strategy"&&<><p>{outcome.result.name} · {outcome.result.observations} candle · Eksperimental</p><div className="metrics"><div>Net profit<strong>{fmt(outcome.result.strategyMetrics?.netProfit)}</strong></div><div>Closed trades<strong>{outcome.result.strategyMetrics?.totalTrades??"—"}</strong></div><div>Win rate<strong>{fmt(outcome.result.strategyMetrics?.winRate)}%</strong></div><div>Profit factor<strong>{fmt(outcome.result.strategyMetrics?.profitFactor)}</strong></div></div><p>{outcome.result.signals.length===0?"Tidak ada order yang dicatat runtime. Hasil nol belum membuktikan kompatibilitas.":outcome.result.signals.length+" order tercatat. Cocokkan dengan TradingView."}</p><details className="dataDetails"><summary>Transaksi yang diteruskan runtime ({outcome.result.drawings.trades.length})</summary><div className="tableWrap"><table><thead><tr><th>Side</th><th>Entry</th><th>Exit</th><th>P/L</th></tr></thead><tbody>{outcome.result.drawings.trades.map((v,i)=><tr key={i}><td>{v.direction}</td><td>{new Date(v.entryTime*1000).toISOString()}</td><td>{new Date(v.exitTime*1000).toISOString()}</td><td>{fmt(v.profit)}</td></tr>)}</tbody></table></div></details>{!!outcome.result.warnings?.length&&<details className="dataDetails" open><summary>Catatan kompatibilitas Pine</summary>{outcome.result.warnings.map((v,i)=><p key={i}>{v}</p>)}</details>}<small>{outcome.result.caveat}</small></>}
 </section>
}
