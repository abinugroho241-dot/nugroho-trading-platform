"use client";
import {useEffect,useState,useRef} from "react";
import {registry,indicator,type IndicatorId} from "../../lib/indicators/engine";
import type {Candle} from "../../lib/market/types";
import type {StrategyConfig} from "../../lib/strategy/advanced";
import type {SavedIndicator} from "../../lib/indicators/saved-library";
import type {runSavedBacktest,TestSource,PlotRule} from "../../lib/strategy/plot-backtest";
import {HFM_DEFAULT,supportsHfmLot,validateBrokerCosts,type BrokerCosts} from "../../lib/strategy/hfm-backtest";
import {inspectPineInputs} from "../../lib/indicators/pine-parameters";
type Props={candles:Candle[];library:SavedIndicator[];formulas:{id:string;name:string;formula:string}[];periods:Partial<Record<IndicatorId,number>>;config:StrategyConfig;activePine?:{source:string;inputs:Record<string,number|string|boolean>};language:"id"|"en";symbol?:string};
type Outcome=ReturnType<typeof runSavedBacktest>;
const fmt=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":n.toLocaleString("id-ID",{maximumFractionDigits:2});
const KEY="ntp-saved-backtest-v1";
export default function SavedBacktest({candles,library,formulas,periods,config,activePine,language,symbol}:Props){
 const [choice,setChoice]=useState("native:SMA"),[plot,setPlot]=useState(""),[comparison,setComparison]=useState<PlotRule["comparison"]>("price"),[threshold,setThreshold]=useState(50),[invert,setInvert]=useState(false),[capital,setCapital]=useState(10000);
 const [useHfm,setUseHfm]=useState(false),[costs,setCosts]=useState<BrokerCosts>(HFM_DEFAULT);
 const [ready,setReady]=useState(false),[running,setRunning]=useState(false),[error,setError]=useState(""),[outcome,setOutcome]=useState<Outcome|null>(null);
 const workerRef=useRef<Worker|null>(null),timerRef=useRef<number|undefined>(undefined);
 useEffect(()=>{try{const x=JSON.parse(localStorage.getItem(KEY)||"null");if(x){setChoice(x.choice||"native:SMA");setPlot(x.plot||"");setComparison(x.comparison==="threshold"?"threshold":"price");setThreshold(Number.isFinite(x.threshold)?x.threshold:50);setInvert(x.invert===true);setCapital(Number.isFinite(x.capital)&&x.capital>0?x.capital:10000);setUseHfm(x.useHfm===true);if(x.costs){try{validateBrokerCosts(x.costs);setCosts(x.costs)}catch{}}}}catch{}setReady(true);return()=>{workerRef.current?.terminate();window.clearTimeout(timerRef.current)}},[]);
 useEffect(()=>{if(ready)try{localStorage.setItem(KEY,JSON.stringify({choice,plot,comparison,threshold,invert,capital,useHfm,costs}))}catch{}},[ready,choice,plot,comparison,threshold,invert,capital,useHfm,costs]);
 useEffect(()=>{setOutcome(null);setError("")},[candles,choice,plot,comparison,threshold,invert,capital,useHfm,costs,JSON.stringify(config),JSON.stringify(activePine),JSON.stringify(library)]);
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
 const supported=Boolean(strategy&&source?.kind==="pine"&&symbol?.replace("/","").toUpperCase()==="XAUUSD"&&supportsHfmLot(source.source));
 const activeLot=source?.kind==="pine"?(source.inputs.lotSize??inspectPineInputs(source.source).find(x=>x.key==="lotSize")?.defaultValue):undefined;
 const broker=useHfm&&supported?costs:undefined;
 const nativePlots=source?.kind==="builtin"?Object.keys(indicator(source.indicator,[],source.period).lines):[];
 function run(){
  if(!source||running||candles.length<35)return;
  if(useHfm&&supported){try{validateBrokerCosts(costs)}catch(e){setError(e instanceof Error?e.message:"Biaya tidak valid");return}}
  setRunning(true);setError("");setOutcome(null);
  const worker=new Worker(new URL("./saved-backtest.worker.ts",import.meta.url));
  workerRef.current=worker;
  const finish=()=>{worker.terminate();workerRef.current=null;window.clearTimeout(timerRef.current);setRunning(false)};
  timerRef.current=window.setTimeout(()=>{finish();setError("Batas waktu pengujian tercapai; tidak ada hasil pengganti.")},120000);
  worker.onmessage=e=>{finish();if(e.data.ok)setOutcome(e.data.result);else setError(e.data.error)};
  worker.onerror=()=>{finish();setError("Backtest worker gagal.")};
  worker.postMessage([candles,source,config,{plot,comparison,threshold,invert},capital,broker]);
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
  {strategy&&<section className="dataDetails">
   <h3>Pengaturan Lot & Broker — HFM Premium XAU/USD</h3>
   <p>Lot asli dari indikator: {String(activeLot??"tidak terdeteksi")}. Parameter indikator lainnya tetap sama.</p>
   {supported?<><label><input type="checkbox" checked={useHfm} disabled={running} onChange={e=>{setUseHfm(e.target.checked);if(e.target.checked&&typeof activeLot==="number")setCosts(c=>({...c,lot:activeLot}))}}/> Gunakan lot dan simulasi biaya HFM</label>
   {useHfm&&<><div className="settingsGrid">
    {([{key:"lot",label:"Lot",step:0.01,min:0.01,max:60},{key:"spread",label:"Spread USD/ounce (round trip)",step:0.01,min:0},{key:"slippage",label:"Slippage USD/ounce per sisi",step:0.01,min:0},{key:"commissionPerLotSide",label:"Komisi USD/lot per sisi",step:0.01,min:0},{key:"overnightPerLot",label:"Biaya inap USD/lot per tanggal UTC",step:0.01,min:0}] as const).map(f=><label key={f.key}>{f.label}<input type="number" step={f.step} min={f.min} max={"max" in f?f.max:undefined} disabled={running} value={costs[f.key]} onChange={e=>setCosts(c=>({...c,[f.key]:e.target.valueAsNumber}))}/></label>)}
   </div><button disabled={running} onClick={()=>setCosts(c=>({...HFM_DEFAULT,lot:c.lot}))}>Reset biaya minimum HFM</button>
   <small>100 ounce per lot · spread mulai USD 0,32 · komisi standar 0 · biaya inap nol hanya asumsi swap-free. <a href="https://www.hfm.com/int/id/trading-instruments/single-product?symbol=XAUUSD" target="_blank" rel="noreferrer">Spesifikasi HFM</a>. Lot override hanya untuk pengujian, tidak mengubah Pine tersimpan.</small>
   <p className="subtleDataNote">Biaya dihitung pada fill simulator yang sama; bukan replay bid/ask HFM. Tidak memodelkan perubahan trigger TP/SL akibat spread, margin call, stop-out, atau kalender swap broker.</p></>}</>:<p>Preset ini hanya tersedia untuk XAU/USD dengan input lotSize dan pemetaan tradeQty=lotSize*100 yang didukung. Instrumen/strategi lain tetap menggunakan pengaturan asli.</p>}
  </section>}
  <p className="subtleDataNote">{strategy?"Strategi Pine memakai aturan dan properti asli skrip dalam runtime eksperimental, maksimal 5.000 candle. Bukan kesetaraan TradingView.":"Indikator bukan strategi otomatis: aturan cross yang dipilih menghasilkan BUY ketika melintas naik, SELL ketika turun (opsional dibalik). Eksekusi open candle berikutnya; biaya, arah, TP/SL memakai pengaturan Backtesting di bawah."}</p>
  <button className="primary" disabled={!source||candles.length<35||running} onClick={run}>{running?"Menghitung…":"Backtest indikator terpilih"}</button>
  <small> {candles.length.toLocaleString("id-ID")} candle dalam rentang terpilih</small>
  {error&&<p className="message" role="alert">{error}</p>}
  {outcome?.kind==="indicator"&&<><p>Plot: {outcome.plot} · {outcome.result.observations} candle</p><div className="metrics"><div>Return<strong>{fmt(outcome.result.returnPct)}%</strong></div><div>Closed trades<strong>{outcome.result.closedTrades}</strong></div><div>Win rate<strong>{fmt(outcome.result.winRatePct)}%</strong></div><div>Max DD<strong>{fmt(outcome.result.maxDrawdownPct)}%</strong></div><div>Profit factor<strong>{fmt(outcome.result.profitFactor)}</strong></div></div><details className="dataDetails"><summary>Riwayat transaksi ({outcome.result.trades.length})</summary><div className="tableWrap"><table><thead><tr><th>Side</th><th>Entry</th><th>Exit</th><th>P/L</th></tr></thead><tbody>{outcome.result.trades.slice(-100).map((v,i)=><tr key={i}><td>{v.side}</td><td>{v.entryDate}</td><td>{v.exitDate}</td><td>{fmt(v.pnl)}</td></tr>)}</tbody></table></div></details></>}
  {outcome?.kind==="strategy"&&<><p>{outcome.result.name} · {outcome.result.observations} candle · Eksperimental</p><div className="metrics"><div>Net profit<strong>{fmt(outcome.result.strategyMetrics?.netProfit)}</strong></div><div>Closed trades<strong>{outcome.result.strategyMetrics?.totalTrades??"—"}</strong></div><div>Win rate<strong>{fmt(outcome.result.strategyMetrics?.winRate)}%</strong></div><div>Profit factor<strong>{fmt(outcome.result.strategyMetrics?.profitFactor)}</strong></div></div><p>{outcome.result.signals.length===0?"Tidak ada order yang dicatat runtime. Hasil nol belum membuktikan kompatibilitas.":outcome.result.signals.length+" order tercatat. Cocokkan dengan TradingView."}</p><details className="dataDetails"><summary>Transaksi yang diteruskan runtime ({outcome.result.drawings.trades.length})</summary><div className="tableWrap"><table><thead><tr><th>Side</th><th>Entry</th><th>Exit</th><th>P/L</th></tr></thead><tbody>{outcome.result.drawings.trades.map((v,i)=><tr key={i}><td>{v.direction}</td><td>{new Date(v.entryTime*1000).toISOString()}</td><td>{new Date(v.exitTime*1000).toISOString()}</td><td>{fmt(v.profit)}</td></tr>)}</tbody></table></div></details>{!!outcome.result.warnings?.length&&<details className="dataDetails" open><summary>Catatan kompatibilitas Pine</summary>{outcome.result.warnings.map((v,i)=><p key={i}>{v}</p>)}</details>}<small>{outcome.result.caveat}</small>{outcome.hfm&&<section className="dataDetails"><h3>HFM — hasil biaya pada fill tertutup (USD)</h3><p>Lot {outcome.hfm.lot} · modal Pine {fmt(outcome.hfm.initial)} · {outcome.hfm.closedTrades} transaksi tertutup</p><div className="metrics"><div>Gross P/L<strong>{fmt(outcome.hfm.gross)}</strong></div><div>Spread<strong>{fmt(outcome.hfm.spreadCost)}</strong></div><div>Slippage<strong>{fmt(outcome.hfm.slippageCost)}</strong></div><div>Komisi + inap<strong>{fmt(outcome.hfm.commission+outcome.hfm.overnight)}</strong></div><div>Net P/L<strong>{fmt(outcome.hfm.net)}</strong></div><div>Win rate net<strong>{fmt(outcome.hfm.winRate)}%</strong></div><div>Profit factor net<strong>{fmt(outcome.hfm.profitFactor)}</strong></div><div>Drawdown realized<strong>{fmt(outcome.hfm.closedDrawdown)}</strong></div><div>Expectancy net<strong>{fmt(outcome.hfm.expectancy)}</strong></div></div><small>{outcome.hfm.model}</small><button onClick={()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(outcome.hfm,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=u;a.download="ntp-hfm-backtest.json";a.click();URL.revokeObjectURL(u)}}>Unduh laporan lengkap HFM</button></section>}</>}
 </section>
}
