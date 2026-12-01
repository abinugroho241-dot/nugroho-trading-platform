"use client";
import {useEffect,useState} from "react";
import type {Candle} from "../../lib/market/types";
import {
  compilePineSubset,runPineSubset,DEFAULT_PINE,type PineProgram
} from "../../lib/indicators/pine-subset";

type Version={id:string;name:string;source:string;created:string};
type Props={
  candles:Candle[];program:PineProgram|null;overrides:Record<string,number>;
  onApply:(program:PineProgram)=>void;
  onReset:()=>void;
  onInputChange:(key:string,value:number)=>void;
  onPlotStyleChange:(index:number,style:{color?:string;width?:number})=>void;
};
const EDITOR_KEY="ntp-pine-editor-v1",VERSIONS_KEY="ntp-pine-versions-v1";

export default function PineEditor({candles,program,overrides,onApply,onReset,onInputChange,onPlotStyleChange}:Props){
  const [source,setSource]=useState(DEFAULT_PINE);
  const [message,setMessage]=useState("Pine subset: ta.sma, ta.ema, ta.rsi(close), input.int, plot, indicator.");
  const [versions,setVersions]=useState<Version[]>([]);
  useEffect(()=>{
    try{
      const s=localStorage.getItem(EDITOR_KEY),v=localStorage.getItem(VERSIONS_KEY);
      if(s)setSource(s);
      if(v){const parsed=JSON.parse(v);if(Array.isArray(parsed))setVersions(parsed.slice(0,25))}
    }catch{/* storage is optional */}
  },[]);
  useEffect(()=>{try{localStorage.setItem(EDITOR_KEY,source)}catch{}},[source]);
  function apply(save=false){
    try{
      const compiled=compilePineSubset(source);
      if(candles.length)runPineSubset(compiled,candles);
      onApply(compiled);
      if(save){
        const next=[{id:crypto.randomUUID(),name:compiled.name,source,created:new Date().toISOString()},...versions].slice(0,25);
        setVersions(next);
        try{localStorage.setItem(VERSIONS_KEY,JSON.stringify(next))}catch{}
      }
      setMessage("PASS — "+compiled.plots.length+" plot divalidasi. "+(save?"Versi disimpan.":"Indikator diterapkan ke chart.")+
        " Input dapat diubah manual di bawah.");
    }catch(e){
      setMessage("ERROR — "+(e instanceof Error?e.message:"Pine syntax is unsupported"));
    }
  }
  async function importSource(file:File|undefined){
    if(!file)return;
    if(file.size>12000){setMessage("File Pine melebihi 12 KB.");return;}
    const text=await file.text();setSource(text);setMessage("File dimuat; klik Terapkan untuk memvalidasi.");
  }
  return <div>
    <h1>Pine Script — Editor Indikator</h1>
    <p className="pineNote"><strong>Kompatibilitas Pine v5/v6 terbatas.</strong> Modul ini menerjemahkan subset Pine ke perhitungan lokal yang aman, bukan interpreter Pine Script lengkap dari TradingView. Kode yang memakai strategy.*, request.security, array, loop, label/box atau logika lain di luar subset akan ditolak, bukan dijalankan secara diam-diam.</p>
    <p>Didukung: <code>indicator("Judul", overlay=true/false)</code>, <code>input.int()</code>, <code>ta.sma()</code>, <code>ta.ema()</code>, <code>ta.rsi(close)</code>, dan <code>plot()</code>. Sumber: open, high, low, close, hl2, hlc3, ohlc4. Maksimal 8 plot; periode 2–200.</p>
    <label>Kode Pine Script
      <textarea className="pineEditorSource" spellCheck={false} value={source} onChange={e=>setSource(e.target.value)}/>
    </label>
    <div className="controls">
      <button className="primary" type="button" onClick={()=>apply(false)}>Validasi & terapkan ke chart</button>
      <button type="button" onClick={()=>apply(true)}>Simpan versi indikator</button>
      <button type="button" onClick={()=>{setSource(DEFAULT_PINE);setMessage("Contoh indikator standar dipulihkan.")}}>Contoh Pine v6</button>
      <label>Impor file .pine / .txt
        <input type="file" accept=".pine,.txt,text/plain" onChange={e=>void importSource(e.target.files?.[0])}/>
      </label>
    </div>
    <p className="message" role="status">{message}</p>
    {program&&<div className="tradeBoxPanel">
      <h3>Pengaturan manual: {program.name}</h3>
      <p>Mode {program.overlay?"overlay harga":"panel oscillator"} · {program.plots.length} plot aktif. Mengubah input menghitung ulang kurva indikator, bukan transaksi.</p>
      <div className="settingsGrid">
        {program.inputs.map(input=><label key={input.key}>{input.label}
          <input type="number" min={input.min} max={input.max} step="1"
            value={overrides[input.key]??input.value}
            onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=input.min&&n<=input.max)onInputChange(input.key,n)}}/>
        </label>)}
      </div>
      <h3>Warna dan ketebalan garis</h3>
      <div className="settingsGrid">
        {program.plots.map((plot,index)=><div className="indicatorCard" key={index}>
          <strong>{plot.title}</strong>
          <div className="indicatorSettings">
            <label>Warna
              <input aria-label={"Warna "+plot.title} type="color" value={plot.color}
                onChange={e=>onPlotStyleChange(index,{color:e.target.value})}/>
            </label>
            <label>Tebal garis
              <select aria-label={"Tebal garis "+plot.title} value={plot.width}
                onChange={e=>onPlotStyleChange(index,{width:Number(e.target.value)})}>
                <option value="1">1 px</option><option value="2">2 px</option>
                <option value="3">3 px</option><option value="4">4 px</option>
              </select>
            </label>
          </div>
        </div>)}
      </div>
      <button type="button" onClick={()=>{onReset();setMessage("Indikator Pine dilepas dari grafik.")}}>Hapus Pine dari grafik</button>
    </div>}
    {versions.length>0&&<div className="tradeBoxPanel">
      <h3>Versi tersimpan di browser ({versions.length})</h3>
      <div className="controls">
        {versions.slice(0,10).map(v=><button key={v.id} type="button" onClick={()=>{setSource(v.source);setMessage("Versi "+v.name+" dimuat ke editor; klik Terapkan.")}}>{v.name} · {v.created.slice(0,10)}</button>)}
      </div>
    </div>}
  </div>;
}
