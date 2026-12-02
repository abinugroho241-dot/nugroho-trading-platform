"use client";
import {useState,useRef,useEffect} from "react";
import type {SavedIndicator,InputValues} from "../../lib/indicators/saved-library";
import type {Validation,Fill} from "../../lib/strategy/signal-validation";
type Props={active?:{source:string;inputs:InputValues};library:SavedIndicator[]};
type Result={report:Validation;bars:number;from:string;to:string;name:string};
const date=(t:number)=>new Date(t*1000).toISOString().replace("T"," ").replace(".000Z"," UTC");
const display=(f?:Fill)=>f?date(f.time)+" · "+f.action+" · "+f.price:"—";
export default function SignalValidation({active,library}:Props){
 const [choice,setChoice]=useState("active"),[ohlc,setOhlc]=useState<File|null>(null),[trades,setTrades]=useState<File|null>(null);
 const [zone,setZone]=useState<"UTC"|"WIB">("WIB"),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<Result|null>(null);
 const workerRef=useRef<Worker|null>(null),timer=useRef<number|undefined>(undefined);
 const saved=library.find(x=>x.id===choice&&x.kind==="pine");
 const source=choice==="active"?active:saved?.kind==="pine"?saved:undefined;
 const sourceKey=JSON.stringify(source??null);
 useEffect(()=>{setResult(null);setConfirmed(false)},[choice,ohlc,trades,zone,sourceKey]);
 useEffect(()=>()=>{workerRef.current?.terminate();window.clearTimeout(timer.current)},[]);
 async function run(){
  if(!source||!ohlc||!trades||busy)return;
  setBusy(true);setError("");setResult(null);
  try{
   if(ohlc.size>12000000||trades.size>12000000)throw Error("Maksimal 12 MB per CSV.");
   const [a,b]=await Promise.all([ohlc.text(),trades.text()]);
   const w=new Worker(new URL("./signal-validation.worker.ts",import.meta.url));workerRef.current=w;
   const finish=()=>{w.terminate();workerRef.current=null;window.clearTimeout(timer.current);setBusy(false)};
   timer.current=window.setTimeout(()=>{finish();setError("Validasi melewati batas waktu. Tidak ada hasil pengganti.")},90000);
   w.onmessage=ev=>{finish();if(ev.data.ok)setResult(ev.data);else setError(ev.data.error)};
   w.onerror=()=>{finish();setError("Worker validasi gagal.")};
   w.postMessage({ohlc:a,trades:b,zone,source:source.source,inputs:source.inputs,confirmed});
  }catch(e){setBusy(false);setError(e instanceof Error?e.message:"Validasi gagal")}
 }
 function exportReport(){
  if(!result)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));
  const link=document.createElement("a");link.href=url;link.download="ntp-signal-validation.json";link.click();URL.revokeObjectURL(url);
 }
 return <section className="backtestCore">
  <h3>Signal Validation Engine — Zero Miss</h3>
  <p className="subtleDataNote">NTP menghitung sendiri pada OHLC referensi yang diimpor. Audit fill BUY, SELL, BUY EXIT, SELL EXIT: timestamp, arah dan harga. Tidak memindahkan sinyal agar terlihat cocok.</p>
  <div className="settingsGrid">
   <label>Strategi Pine<select value={choice} disabled={busy} onChange={e=>setChoice(e.target.value)}><option value="active">Pine aktif</option>{library.filter(v=>v.kind==="pine").map(v=><option value={v.id} key={v.id}>{v.name}</option>)}</select></label>
   <label>Zona waktu CSV tanpa offset<select value={zone} disabled={busy} onChange={e=>setZone(e.target.value as "UTC"|"WIB")}><option value="WIB">WIB (UTC+7)</option><option value="UTC">UTC</option></select></label>
   <label>1. OHLC TradingView (.csv)<input aria-label="Validation OHLC CSV" type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>setOhlc(e.target.files?.[0]??null)}/></label>
   <label>2. List of Trades (.csv)<input aria-label="Validation trades CSV" type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>setTrades(e.target.files?.[0]??null)}/></label>
  </div>
  <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Saya mengonfirmasi CSV berasal dari chart dan strategi yang sama, mencakup seluruh fill, histori awal/warm-up, parameter serta properti eksekusi yang identik; hanya candle selesai.</label>
  <p className="subtleDataNote">Maksimal 5.000 candle. CSV OHLC: time,open,high,low,close[,volume]. CSV transaksi: time,action,price atau ekspor List of Trades bahasa Inggris (Date and time, Type, Price USD). Gunakan titik desimal. Tidak ada file yang dikirim ke server. TP/SL yang belum terisi tidak diaudit oleh daftar transaksi ini.</p>
  <button className="primary" disabled={!ohlc||!trades||!source||busy} onClick={()=>void run()}>{busy?"Membandingkan…":"Validasi Zero Miss"}</button>
  {error&&<p role="alert" className="message">{error}</p>}
  {result&&<div>
   <h3>{result.report.status==="ZERO_MISS"?"ZERO MISS — fill cocok pada sampel ini":result.report.status==="MISMATCH"?"MISMATCH — perlu koreksi":"NOT VERIFIED — belum dapat disahkan"}</h3>
   <p>{result.name} · {result.bars} candle · {result.from} s.d. {result.to}</p>
   <div className="metrics"><div>Referensi<strong>{result.report.reference}</strong></div><div>NTP<strong>{result.report.actual}</strong></div><div>Cocok<strong>{result.report.matched}</strong></div><div>Hilang<strong>{result.report.missing}</strong></div><div>Berlebih<strong>{result.report.extra}</strong></div><div>Harga berbeda<strong>{result.report.priceMismatch}</strong></div></div>
   {result.report.blockers.map((b,i)=><p className="message" key={i}>{b}</p>)}
   {result.report.differences.length>0&&<div className="tableWrap"><table><thead><tr><th>Perbedaan</th><th>TradingView</th><th>NTP</th></tr></thead><tbody>{result.report.differences.slice(0,100).map((d,i)=><tr key={i}><td>{d.kind}</td><td>{display(d.reference)}</td><td>{display(d.actual)}</td></tr>)}</tbody></table><small>100 selisih pertama; unduh laporan untuk semua baris.</small></div>}
   <button onClick={exportReport}>Unduh laporan audit</button>
   <p className="subtleDataNote">Kesamaan sampel historis bukan jaminan sinyal live, seluruh strategi Pine, atau performa masa depan.</p>
  </div>}
 </section>
}
