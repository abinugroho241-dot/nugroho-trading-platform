"use client";
import {useEffect,useMemo,useState} from "react";
import type {Candle} from "../../lib/market/types";
import {compilePineSubset,runPineSubset,DEFAULT_PINE,type PineProgram} from "../../lib/indicators/pine-subset";
import {auditPineSource,MAX_PINE_SOURCE_CHARS,type PineAudit} from "../../lib/indicators/pine-audit";
import {inspectPineInputs} from "../../lib/indicators/pine-parameters";
import {executePineWorker} from "../../lib/indicators/pine-worker-client";
import type {RuntimePineResult} from "../../lib/indicators/pine-runtime-adapter";
import PineSettingsDialog from "./pine-settings-dialog";
import type {PineSettingsValue,PineStyle} from "./pine-settings-dialog";

type Version={id:string;name:string;source:string;created:string};
type Props={
  candles:Candle[];
  program:PineProgram|null;
  overrides:Record<string,number>;
  onApply:(program:PineProgram)=>void;
  onReset:()=>void;
  onInputChange:(key:string,value:number)=>void;
  onPlotStyleChange:(index:number,style:{color?:string;width?:number})=>void;
  onRuntimeApply:(source:string,result:RuntimePineResult,inputs:Record<string,number|string|boolean>,styles:Record<string,PineStyle>)=>void;
  onRuntimeClear:()=>void;
  onSourceApplied:(source:string,inputs:Record<string,number|string|boolean>)=>void;
  activeSource:string;activeInputs:Record<string,number|string|boolean>;activeStyles:Record<string,PineStyle>;
  onSaveIndicator:(source:string,inputs:Record<string,number|string|boolean>,styles:Record<string,PineStyle>,name?:string)=>void;
};
const EDITOR_KEY="ntp-pine-editor-v1",VERSIONS_KEY="ntp-pine-versions-v1";
const fmt=(n:number)=>n.toLocaleString("id-ID");

export default function PineEditor({
  candles,program,overrides,onApply,onReset,onInputChange,onPlotStyleChange,
  onRuntimeApply,onRuntimeClear,onSourceApplied,activeSource,activeInputs,activeStyles,onSaveIndicator
}:Props){
  const [source,setSource]=useState(DEFAULT_PINE);
  const [message,setMessage]=useState("Pine v5/v6: analisis strategi atau terapkan indikator subset.");
  const [audit,setAudit]=useState<PineAudit|null>(null);
  const [versions,setVersions]=useState<Version[]>([]);
  const [storageReady,setStorageReady]=useState(false);
  const [running,setRunning]=useState(false),[showSettings,setShowSettings]=useState(false);
  const [inputs,setInputs]=useState<Record<string,number|string|boolean>>({});
  const [runtime,setRuntime]=useState<RuntimePineResult|null>(null);
  const [plotStyles,setPlotStyles]=useState<Record<string,PineStyle>>({});

  useEffect(()=>{
    try{
      const prior=localStorage.getItem(EDITOR_KEY);
      const saved=localStorage.getItem(VERSIONS_KEY);
      if(prior!==null)setSource(prior);
      else setSource(activeSource);
      if(prior===activeSource||prior===null){setInputs(activeInputs);setPlotStyles(activeStyles)}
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
  async function analyzeAndApply(script=source,overrideInputs=inputs,overrideStyles=plotStyles){
    setAudit(null);setRuntime(null);onRuntimeClear();
    if(running)return;
    setRunning(true);
    try{
      const report=auditPineSource(script);
      setAudit(report);
      if(report.kind!=="indicator"&&report.kind!=="strategy"){
        setMessage("NOT EXECUTABLE — "+report.kind+"; deklarasi Pine tidak didukung.");
        return;
      }
      if(candles.length<10)throw Error("Muat minimal 10 candle pada halaman Grafik terlebih dahulu.");
      const defaults=inspectPineInputs(script);
      const combinedInputs:Record<string,number|string|boolean>=Object.fromEntries(
        defaults.map(p=>[p.key,overrideInputs[p.key]??p.defaultValue]));
      setInputs(combinedInputs);onSourceApplied(script,combinedInputs);
      if(report.kind==="indicator"){
        try{
          const compiled=compilePineSubset(script);
          const numeric=Object.fromEntries(Object.entries(combinedInputs)
            .filter(([,value])=>typeof value==="number")) as Record<string,number>;
          runPineSubset(compiled,candles,numeric);
          onRuntimeClear();onApply(compiled);setRuntime(null);
          for(const input of compiled.inputs){
            const value=numeric[input.key];
            if(Number.isInteger(value))onInputChange(input.key,value);
          }
          setMessage("PASS — indikator subset dihitung memakai input yang dipilih. Anda dapat membuka ⚙ Pengaturan.");
          return;
        }catch{/* Try extended engine for unsupported indicator syntax. */}
      }
      const result=await executePineWorker(script,candles,combinedInputs);
      setRuntime(result);onReset();onRuntimeApply(script,result,combinedInputs,overrideStyles);
      setMessage((result.warnings?.length?"EKSEKUSI EKSPERIMENTAL DENGAN CATATAN — ":"PASS EKSPERIMENTAL — ")+result.plots.length+" plot, "+
        result.signals.length+" sinyal, "+result.observations+
        " candle. Kesetaraan TradingView belum terverifikasi."+(report.kind==="strategy"&&!result.signals.length?" Tidak ada order tercatat.":""));
    }catch(error){
      setMessage("TIDAK KOMPATIBEL / ERROR — "+
        (error instanceof Error?error.message:"Pine execution failed")+
        ". Tidak ada hasil backtest pengganti.");
    }finally{setRunning(false)}
  }
  function handleSettingsApply(value:PineSettingsValue){
    setShowSettings(false);setSource(value.source);setInputs(value.inputs);
    setPlotStyles(value.styles);
    if(runtime||!program){void analyzeAndApply(value.source,value.inputs,value.styles);}
    else{
      try{
        const compiled=compilePineSubset(value.source);
        const numeric=Object.fromEntries(Object.entries(value.inputs).filter(([,v])=>typeof v==="number")) as Record<string,number>;
        runPineSubset(compiled,candles,numeric);
        onApply(compiled);onSourceApplied(value.source,value.inputs);
        for(const [index,plot] of compiled.plots.entries()){
          const style=value.styles[plot.title];
          if(style)onPlotStyleChange(index,style);
        }
        for(const [key,v] of Object.entries(value.inputs)){
          if(typeof v==="number"&&compiled.inputs.some(i=>i.key===key))onInputChange(key,v);
        }
        setMessage("Pengaturan indikator diperbarui.");
      }catch{void analyzeAndApply(value.source,value.inputs,value.styles)}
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
      onSaveIndicator(source,inputs,plotStyles,version.name);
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
    <p className="pineNote">NTP mendukung indikator subset dan mencoba kode <code>strategy()</code> melalui runtime Pine MIT eksperimental.
    Input dapat diubah di ⚙ Pengaturan. Skrip yang belum kompatibel akan melaporkan error; hasil belum dijamin identik dengan TradingView.
    Maksimal 5.000 candle per eksekusi Pine eksperimen. Tidak ada order sungguhan.</p>
    <p>Impor atau tempel Pine v5/v6. Batas sumber {fmt(MAX_PINE_SOURCE_CHARS)} karakter. Semua kode tetap bisa diedit manual.</p>
    <label>Kode Pine Script
      <textarea className="pineEditorSource" spellCheck={false} value={source}
        onChange={e=>{setSource(e.target.value);setAudit(null)}}/>
    </label>
    <small>{fmt(characters)} / {fmt(MAX_PINE_SOURCE_CHARS)} karakter · {fmt(lineCount)} baris.
      {characters>MAX_PINE_SOURCE_CHARS?" Melebihi batas aman; perkecil kode sebelum dianalisis.":""}
    </small>
    <div className="controls" style={{marginTop:12}}>
      <button className="primary" type="button" onClick={()=>void analyzeAndApply()} disabled={running}>{running?"Menguji Pine…":"Analisis & Jalankan Pine"}</button>
      <button type="button" onClick={()=>setShowSettings(true)}>⚙ Pengaturan</button>
      <button type="button" onClick={saveVersion}>Simpan indikator / strategi</button>
      <button type="button" onClick={exportSource}>Ekspor .pine</button>
      <button type="button" onClick={()=>{
        setSource(DEFAULT_PINE);setAudit(null);setMessage("Contoh indikator Pine v6 dipulihkan di editor.");
      }}>Contoh Pine v6</button>
      <label>Impor file .pine / .txt
        <input type="file" accept=".pine,.txt,text/plain" onChange={e=>void importSource(e.target.files?.[0])}/>
      </label>
    </div>
    <p className="message" role="status">{message}</p>
    {showSettings&&<PineSettingsDialog source={source}
       initialInputs={Object.fromEntries(inspectPineInputs(source).map(p=>[p.key,inputs[p.key]??p.defaultValue]))}
       initialStyles={plotStyles}
       plots={runtime?runtime.plots.map(p=>({name:p.name,color:p.color,width:p.width})):
         program?program.plots.map(p=>({name:p.title,color:p.color,width:p.width})):[]}
       onClose={()=>setShowSettings(false)} onApply={handleSettingsApply} isRunning={running}/>}
    {runtime&&<div className="tradeBoxPanel">
       <h3>{runtime.name} · Pine Runtime Eksperimental</h3>
       <div className="metrics">
         <div>Bar<strong>{runtime.observations}</strong></div>
         <div>Sinyal<strong>{runtime.signals.length}</strong></div>
         <div>Plot<strong>{runtime.plots.length}</strong></div>
         {runtime.strategyMetrics&&<>
           <div>Net Profit<strong>{runtime.strategyMetrics.netProfit.toLocaleString("id-ID")}</strong></div>
           <div>Closed Trades<strong>{runtime.strategyMetrics.totalTrades}</strong></div>
           <div>Win Rate<strong>{runtime.strategyMetrics.winRate.toFixed(2)}%</strong></div>
         </>}
       </div>
       {!!runtime.warnings?.length&&<details className="dataDetails" open><summary>Catatan kompatibilitas ({runtime.warnings.length})</summary>{runtime.warnings.map((v,i)=><p key={i}>{v}</p>)}</details>}
       <small>{runtime.caveat}</small>
     </div>}
    {audit&&!runtime&&<div className="tradeBoxPanel">
      <h3>Hasil audit Pine — {audit.title??"Tanpa judul"}</h3>
      <div className="metrics">
        <div>Jenis kode<strong>{audit.kind.toUpperCase()}</strong></div>
        <div>Versi Pine<strong>{audit.version??"—"}</strong></div>
        <div>Panjang<strong>{fmt(audit.characters)} karakter</strong></div>
        <div>Status eksekusi<strong>{runtime?"RUNTIME EKSPERIMENTAL":audit.executableInNtp?"Subset":"PERLU UJI"}</strong></div>
      </div>
      <p><strong>{audit.summary}</strong></p>
      {audit.issues.length>0&&<>
        <h3>Temuan kompatibilitas ({audit.issues.length})</h3>
        <div className="tableWrap"><table><thead><tr><th>Baris</th><th>Fungsi</th><th>Status</th><th>Penjelasan</th></tr></thead>
          <tbody>{audit.issues.slice(0,40).map((issue,i)=><tr key={i}>
            <td>{issue.line}</td><td>{issue.feature}</td><td>{issue.severity}</td><td>{issue.detail}</td>
          </tr>)}</tbody></table></div>
      </>}
      {audit.kind==="strategy"&&<p className="pineNote">Strategi hanya dinyatakan berjalan jika runtime menghasilkan PASS. Laporan audit di atas menggunakan pemeriksa subset lama, bukan hasil mesin Pine eksperimen.</p>}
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
