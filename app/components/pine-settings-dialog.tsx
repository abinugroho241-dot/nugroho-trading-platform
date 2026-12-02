"use client";
import {useEffect,useMemo,useState} from "react";
import {inspectPineInputs,inspectPineProperties,updatePineProperty,type PineParameter} from "../../lib/indicators/pine-parameters";
export type PineStyle={color?:string;width?:number;visible?:boolean};
export type PineSettingsValue={source:string;inputs:Record<string,number|string|boolean>;styles:Record<string,PineStyle>};
type Props={
  source:string;initialInputs:Record<string,number|string|boolean>;
  initialStyles:Record<string,PineStyle>;
  plots:{name:string;color:string;width:number}[];
  onClose:()=>void;onApply:(value:PineSettingsValue)=>void;isRunning?:boolean;
};
type Tab="input"|"properties"|"style"|"visibility";

export default function PineSettingsDialog({
  source,initialInputs,initialStyles,plots,onClose,onApply,isRunning=false
}:Props){
  const [tab,setTab]=useState<Tab>("input");
  const [inputs,setInputs]=useState(initialInputs);
  const [styles,setStyles]=useState(initialStyles);
  const [currentSource,setCurrentSource]=useState(source);
  const [error,setError]=useState("");
  const params=useMemo(()=>inspectPineInputs(currentSource),[currentSource]);
  const properties=useMemo(()=>inspectPineProperties(currentSource),[currentSource]);
  const groups=useMemo(()=>{
    const grouped=new Map<string,PineParameter[]>();
    for(const field of params){
      const group=field.group||"General";
      grouped.set(group,[...(grouped.get(group)??[]),field]);
    }
    return [...grouped.entries()];
  },[params]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")onClose()};
    document.addEventListener("keydown",onKey);
    return ()=>document.removeEventListener("keydown",onKey);
  },[onClose]);
  function apply(){
    try{
      for(const param of params){
        const value=inputs[param.key]??param.defaultValue;
        if((param.type==="int"||param.type==="float")&&
          (typeof value!=="number"||!Number.isFinite(value)||
            (param.min!==undefined&&value<param.min)||
            (param.max!==undefined&&value>param.max)))
          throw Error(param.title+" di luar batas yang diizinkan.");
      }
      setError("");
      onApply({source:currentSource,inputs,styles});
    }catch(e){setError(e instanceof Error?e.message:"Invalid settings")}
  }
  const updateStyle=(name:string,update:PineStyle)=>
    setStyles(old=>({...old,[name]:{...old[name],...update}}));
  function renderInput(p:PineParameter){
    const value=inputs[p.key]??p.defaultValue;
    if(p.type==="bool"){
      return <label key={p.key} className="pineSettingCheck">
        <input type="checkbox" checked={value===true}
          onChange={e=>setInputs(old=>({...old,[p.key]:e.target.checked}))}/>
        <span>{p.title}</span>
      </label>;
    }
    if(p.type==="time"){
      const date=typeof value==="number"&&Number.isFinite(value)?new Date(value+7*3600000).toISOString().slice(0,16):"";
      return <label key={p.key}>{p.title} (WIB)<input type="datetime-local" value={date}
        onChange={e=>{const timestamp=Date.parse(e.target.value+"+07:00");if(Number.isFinite(timestamp))setInputs(old=>({...old,[p.key]:timestamp}))}}/></label>;
    }
    if(p.type==="color"){
      return <label key={p.key}>{p.title}
        <input type="color" value={typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value)?value:"#38bdf8"}
          onChange={e=>setInputs(old=>({...old,[p.key]:e.target.value}))}/>
      </label>;
    }
    if(p.options?.length){
      return <label key={p.key}>{p.title}
        <select value={String(value)} onChange={e=>setInputs(old=>({...old,[p.key]:
          p.type==="int"||p.type==="float"?Number(e.target.value):e.target.value}))}>
          {p.options.map(option=><option value={option} key={option}>{option}</option>)}
        </select>
      </label>;
    }
    if(p.type==="string"){
      return <label key={p.key}>{p.title}
        <input type="text" value={String(value)}
          onChange={e=>setInputs(old=>({...old,[p.key]:e.target.value}))}/>
      </label>;
    }
    return <label key={p.key}>{p.title}
      <input type="number" step={p.step??(p.type==="int"?1:"any")} min={p.min} max={p.max}
        value={String(value)}
        onChange={e=>{const next=Number(e.target.value);
          if(Number.isFinite(next))setInputs(old=>({...old,[p.key]:next}));}}/>
    </label>;
  }
  return <div className="pineModalBackdrop" role="presentation" onMouseDown={e=>{
    if(e.target===e.currentTarget)onClose();
  }}>
    <section className="pineModal" role="dialog" aria-modal="true"
      aria-label="Pine indicator settings">
      <header className="pineModalHeader">
        <strong>{inspectPineProperties(currentSource).length?"Strategy":"Pine Script"} — Pengaturan</strong>
        <button type="button" aria-label="Tutup" onClick={onClose}>✕</button>
      </header>
      <nav className="pineModalTabs" aria-label="Pengaturan indikator">
        {([["input","Input"],["properties","Properti"],["style","Corak"],["visibility","Visibilitas"]] as const).map(([id,label])=>
          <button type="button" key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}>
            {label}
          </button>
        )}
      </nav>
      <div className="pineModalContent">
        {tab==="input"&&(groups.length?groups.map(([group,items])=>
          <section className="pineSettingsGroup" key={group}>
            <h4>{group}</h4>
            <div className="pineSettingsGrid">{items.map(renderInput)}</div>
          </section>):<p>Tidak ada input.int/float/bool/string/color yang ditemukan pada skrip.</p>)}
        {tab==="properties"&&(properties.length?<>
          <div className="pineSettingsGrid">
            {properties.map(property=><label key={property.key}>{property.label}
              {property.type==="boolean"?
                <input type="checkbox" checked={property.value==="true"}
                  onChange={e=>setCurrentSource(old=>updatePineProperty(old,property.key,String(e.target.checked)))}/>
                :<input type={property.type==="number"?"number":"text"}
                  step="any" value={property.value}
                  onChange={e=>{
                    try{
                      const value=e.target.value;
                      if(value==="")return;
                      setCurrentSource(old=>updatePineProperty(old,property.key,value));
                    }catch{/* retain last valid value */}}}/>}
            </label>)}
          </div>
          <small>Properti mengubah deklarasi strategi dan diproses ulang ketika diterapkan.</small>
        </>:<p>Properti strategy() tidak ditemukan.</p>)}
        {tab==="style"&&(plots.length?plots.map(plot=><div className="pineStyleRow" key={plot.name}>
          <span>{plot.name}</span>
          <label>Warna<input aria-label={"Warna "+plot.name} type="color"
            value={styles[plot.name]?.color??plot.color}
            onChange={e=>updateStyle(plot.name,{color:e.target.value})}/></label>
          <label>Lebar<select aria-label={"Lebar "+plot.name}
            value={styles[plot.name]?.width??plot.width}
            onChange={e=>updateStyle(plot.name,{width:Number(e.target.value)})}>
              <option value="1">1px</option><option value="2">2px</option>
              <option value="3">3px</option><option value="4">4px</option>
            </select></label>
        </div>):<p>Jalankan skrip dahulu untuk melihat plot yang didukung.</p>)}
        {tab==="visibility"&&(plots.length?plots.map(plot=><label className="pineSettingCheck" key={plot.name}>
          <input type="checkbox" checked={styles[plot.name]?.visible!==false}
            onChange={e=>updateStyle(plot.name,{visible:e.target.checked})}/>
          {plot.name}
        </label>):<p>Belum ada plot aktif.</p>)}
        {error&&<p className="message" role="alert">{error}</p>}
      </div>
      <footer className="pineModalFooter">
        <button type="button" onClick={onClose}>Batal</button>
        <button type="button" className="primary" onClick={apply} disabled={isRunning}>
          {isRunning?"Memproses…":"OK · Terapkan"}
        </button>
      </footer>
    </section>
  </div>;
}
