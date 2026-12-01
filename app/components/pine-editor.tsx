"use client";
import {useEffect,useMemo,useState} from "react";
import type {Candle} from "../../lib/market/types";
import {compilePineSubset,runPineSubset,DEFAULT_PINE,type PineProgram} from "../../lib/indicators/pine-subset";
import {auditPineSource,MAX_PINE_SOURCE_CHARS,type PineAudit} from "../../lib/indicators/pine-audit";

type Version={id:string;name:string;source:string;created:string};
type Props={
  candles:Candle[];
  program:PineProgram|null;
  overrides:Record<string,number>;
  onApply:(program:PineProgram)=>void;
  onReset:()=>void;
  onInputChange:(key:string,value:number)=>void;
  onPlotStyleChange:(index:number,style:{color?:string;width?:number})=>void;
};
const EDITOR_KEY="ntp-pine-editor-v1",VERSIONS_KEY="ntp-pine-versions-v1";
const fmt=(n:number)=>n.toLocaleString("id-ID");

export default function PineEditor({candles,program,overrides,onApply,onReset,onInputChange,onPlotStyleChange}:Props){
  const [source,setSource]=useState(DEFAULT_PINE);
  const [message,setMessage]=useState("Pine v5/v6: analisis strategi atau terapkan indikator subset.");
  const [audit,setAudit]=useState<PineAudit|null>(null);
  const [versions,setVersions]=useState<Version[]>([]);
  const [storageReady,setStorageReady]=useState(false);

  useEffect(()=>{
    try{
      const prior=localStorage.getItem(EDITOR_KEY);
      const saved=localStorage.getItem(VERSIONS_KEY);
      if(prior!==null)setSource(prior);
      if(saved){
        const parsed=JSON.parse(saved);
        if(Array.isArray(parsed))setVersions(parsed.filter(v=>v&&typeof v.source==="string"&&typeof v.name==="string").slice(0,25));
      }
    }catch{/* local storage is optional */}
    setStorageReady(true);
  },[]);
  useEffect(()=>{
    if(!storageReady)return;
    try{localStorage.setItem(EDITOR_KEY,source)}catch{/* storage quota */}
  },[source,storageReady]);

  const characters=source.length;
  const lineCount=useMemo(()=>source.split(/\r\n|\n|\r/).length,[source]);
  function analyzeAndApply(){
    setAudit(null);
    try{
      const report=auditPineSource(source);
      setAudit(report);
      if(report.kind==="strategy"){
        setMessage("STRATEGY INSPECTION ONLY — "+fmt(report.characters)+" karakter diterima. "+
          "Deklarasi strategy() dikenali, tetapi strategi Pine ini belum dieksekusi atau dibacktest oleh NTP. "+
          "Lihat rincian kompatibilitas di bawah.");
        return;
      }
      if(report.kind!=="indicator"){
        setMessage("NOT EXECUTABLE — kode dikenali sebagai "+report.kind+". Silakan lihat laporan kompatibilitas.");
        return;
      }
      if(report.issues.some(issue=>issue.severity==="BLOCKED")){
        setMessage("INDICATOR NOT SUPPORTED — "+report.issues.length+" temuan kompatibilitas; tidak ada perhitungan palsu.");
        return;
      }
      const compiled=compilePineSubset(source);
      if(candles.length)runPineSubset(compiled,candles);
      onApply(compiled);
      setMessage("PASS — "+compiled.plots.length+" plot dihitung menggunakan subset Pine. "+
        "Input, warna, dan ketebalan garis dapat diedit manual.");
    }catch(error){
      setMessage("ERROR — "+(error instanceof Error?error.message:"Pine source validation failed"));
    }
  }
  function saveVersion(){
    try{
      const report=auditPineSource(source);
      setAudit(report);
      const version={
        id:crypto.randomUUID(),
        name:report.title??"Pine "+report.kind,
        source,created:new Date().toISOString()
      };
      const next=[version,...versions].slice(0,25);
      setVersions(next);
      try{localStorage.setItem(VERSIONS_KEY,JSON.stringify(next))}catch{
        setMessage("PERINGATAN — kapasitas browser tidak cukup untuk menyimpan semua versi. Gunakan ekspor .pine.");
        return;
      }
      setMessage("SOURCE SAVED — "+version.name+" disimpan di browser. "+
        (report.kind==="strategy"?"Ini belum berarti strategi dieksekusi atau dibacktest.":"Klik Analisis & terapkan untuk indikator yang kompatibel."));
    }catch(error){setMessage("ERROR — "+(error instanceof Error?error.message:"Unable to save Pine"))}
  }
  async function importSource(file:File|undefined){
    if(!file)return;
    if(file.size>MAX_PINE_SOURCE_CHARS){
      setMessage("ERROR — file melebihi "+fmt(MAX_PINE_SOURCE_CHARS)+" byte. File tidak menggantikan kode yang ada.");
      return;
    }
    try{
      const content=await file.text();
      if(content.length>MAX_PINE_SOURCE_CHARS)throw Error("Pine melebihi batas aman editor");
      setSource(content);setAudit(null);
      setMessage("IMPORTED — "+file.name+" ("+fmt(content.length)+" karakter). Klik Analisis & terapkan.");
    }catch(error){setMessage("ERROR — "+(error instanceof Error?error.message:"File cannot be read"))}
  }
  function exportSource(){
    const blob=new Blob([source],{type:"text/plain;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="ntp-pine-script.pine";link.click();
    URL.revokeObjectURL(url);
  }
  return <div>
    <h1>Pine Script — Editor Indikator & Strategi</h1>
    <p className="pineNote">
      <strong>Dua tingkat kompatibilitas:</strong> NTP dapat menjalankan subset indikator Pine (SMA/EMA/RSI/input.int/plot).
      Kode <code>strategy(...)</code> berukuran besar dapat disimpan dan diperiksa, tetapi <strong>belum dapat dieksekusi menjadi backtest Pine asli</strong>.
      Pemeriksaan kode tidak sama dengan kompilasi Pine di TradingView.
    </p>
    <p>Impor atau tempel Pine v5/v6. Batas sumber {fmt(MAX_PINE_SOURCE_CHARS)} karakter. Semua kode tetap bisa diedit manual.</p>
    <label>Kode Pine Script
      <textarea className="pineEditorSource" spellCheck={false} value={source}
        onChange={e=>{setSource(e.target.value);setAudit(null)}}/>
    </label>
    <small>{fmt(characters)} / {fmt(MAX_PINE_SOURCE_CHARS)} karakter · {fmt(lineCount)} baris.
      {characters>MAX_PINE_SOURCE_CHARS?" Melebihi batas aman; perkecil kode sebelum dianalisis.":""}
    </small>
    <div className="controls" style={{marginTop:12}}>
      <button className="primary" type="button" onClick={analyzeAndApply}>Analisis & terapkan jika kompatibel</button>
      <button type="button" onClick={saveVersion}>Simpan sumber/versi Pine</button>
      <button type="button" onClick={exportSource}>Ekspor .pine</button>
      <button type="button" onClick={()=>{
        setSource(DEFAULT_PINE);setAudit(null);setMessage("Contoh indikator Pine v6 dipulihkan di editor.");
      }}>Contoh Pine v6</button>
      <label>Impor file .pine / .txt
        <input type="file" accept=".pine,.txt,text/plain" onChange={e=>void importSource(e.target.files?.[0])}/>
      </label>
    </div>
    <p className="message" role="status">{message}</p>
    {audit&&<div className="tradeBoxPanel">
      <h3>Hasil audit Pine — {audit.title??"Tanpa judul"}</h3>
      <div className="metrics">
        <div>Jenis kode<strong>{audit.kind.toUpperCase()}</strong></div>
        <div>Versi Pine<strong>{audit.version??"—"}</strong></div>
        <div>Panjang<strong>{fmt(audit.characters)} karakter</strong></div>
        <div>Status eksekusi<strong>{audit.kind==="strategy"?"BELUM DIDUKUNG":audit.executableInNtp?"Perlu validasi subset":"BELUM DIDUKUNG"}</strong></div>
      </div>
      <p><strong>{audit.summary}</strong></p>
      {audit.issues.length>0&&<>
        <h3>Temuan kompatibilitas ({audit.issues.length})</h3>
        <div className="tableWrap"><table><thead><tr><th>Baris</th><th>Fungsi</th><th>Status</th><th>Penjelasan</th></tr></thead>
          <tbody>{audit.issues.slice(0,40).map((issue,i)=><tr key={i}>
            <td>{issue.line}</td><td>{issue.feature}</td><td>{issue.severity}</td><td>{issue.detail}</td>
          </tr>)}</tbody></table></div>
      </>}
      {audit.kind==="strategy"&&<p className="pineNote">NTP tidak menghasilkan transaksi, TP/SL, rasio kemenangan, atau equity curve dari strategi ini sampai ada interpreter strategi yang benar-benar kompatibel dan teruji. Fitur backtest bawaan NTP adalah mesin terpisah.</p>}
    </div>}
    {program&&<div className="tradeBoxPanel">
      <h3>Pengaturan manual: {program.name}</h3>
      <p>Mode {program.overlay?"overlay harga":"oscillator"} · {program.plots.length} plot. Perubahan input menghitung ulang kurva indikator; tidak membuka order.</p>
      <div className="settingsGrid">{program.inputs.map(input=><label key={input.key}>{input.label}
        <input type="number" min={input.min} max={input.max} step="1"
          value={overrides[input.key]??input.value}
          onChange={e=>{const n=Number(e.target.value);
            if(Number.isInteger(n)&&n>=input.min&&n<=input.max)onInputChange(input.key,n);
          }}/>
      </label>)}</div>
      <h3>Warna dan ketebalan garis</h3>
      <div className="settingsGrid">{program.plots.map((plot,index)=><div className="indicatorCard" key={index}>
        <strong>{plot.title}</strong><div className="indicatorSettings">
          <label>Warna<input aria-label={"Warna "+plot.title} type="color" value={plot.color}
            onChange={e=>onPlotStyleChange(index,{color:e.target.value})}/></label>
          <label>Tebal<select aria-label={"Tebal garis "+plot.title} value={plot.width}
            onChange={e=>onPlotStyleChange(index,{width:Number(e.target.value)})}>
            <option value="1">1 px</option><option value="2">2 px</option>
            <option value="3">3 px</option><option value="4">4 px</option>
          </select></label>
        </div>
      </div>)}</div>
      <button type="button" onClick={()=>{onReset();setMessage("Indikator Pine dilepas dari grafik.")}}>Hapus Pine dari grafik</button>
    </div>}
    {versions.length>0&&<div className="tradeBoxPanel">
      <h3>Versi tersimpan di browser ({versions.length})</h3>
      <div className="controls">{versions.slice(0,10).map(v=><button key={v.id} type="button" onClick={()=>{
        setSource(v.source);setAudit(null);setMessage("Versi "+v.name+" dibuka untuk diedit.");
      }}>{v.name} · {v.created.slice(0,10)}</button>)}</div>
    </div>}
  </div>;
}
