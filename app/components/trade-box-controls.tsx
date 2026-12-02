"use client";
import {validateTradeBox,suggestedTradeBox,moveTradePrice,type TradeBox,type TradeSide} from "../../lib/chart/trade-box";

type Field="entry"|"takeProfit"|"stopLoss";
type Props={
  box:TradeBox|null;lastClose:number|null;
  picking:Field|null;
  onChange:(box:TradeBox|null)=>void;
  onPick:(field:Field|null)=>void;
};
export default function TradeBoxControls({box,lastClose,picking,onChange,onPick}:Props){
  let error="",metrics:ReturnType<typeof validateTradeBox>|null=null;
  if(box){try{metrics=validateTradeBox(box)}catch(e){error=e instanceof Error?e.message:"Invalid TP/SL"}}
  const update=(field:Field,value:number)=>{
    if(!box||!Number.isFinite(value)||value<=0)return;
    try{onChange(moveTradePrice(box,field,value))}catch{/* keep last valid position */}
  };
  const setSide=(side:TradeSide)=>{if(box){onChange(suggestedTradeBox(box.entry,side));onPick(null)}};
  return <div className="tradeBoxPanel">
    <div className="controls">
      <strong>{box?"✥ Posisi "+box.side.toUpperCase():"Box TP / SL"}</strong>
      {box?<button type="button" onClick={()=>{onChange(null);onPick(null)}}>Hapus box</button>:
        <button className="primary" type="button" disabled={!lastClose||lastClose<=0} onClick={()=>{
          if(lastClose)onChange(suggestedTradeBox(lastClose));
        }}>+ Tambah Box TP/SL</button>}
    </div>
    {!box?<p className="subtleDataNote">Klik tambah untuk membuat posisi; setelah itu tarik garis ENTRY pada grafik ke harga yang Anda tentukan.</p>:<>
      <div className="tradeDragHint">
        <span>↕ <strong>Geser garis ENTRY, TP atau SL langsung pada chart</strong></span>
        <button type="button" className={picking==="entry"?"primary":""}
          onClick={()=>onPick(picking==="entry"?null:"entry")}>
          {picking==="entry"?"Batal pilih Entry":"⌖ Tentukan ENTRY di chart"}
        </button>
        <span className="tradeDragCurrentPrice">ENTRY {box.entry.toLocaleString("id-ID",{maximumFractionDigits:5})}</span>
      </div>
      {picking&&<p className="message" role="status">⌖ Klik harga yang diinginkan pada grafik untuk menetapkan {picking==="entry"?"ENTRY":picking==="takeProfit"?"TP":"SL"}.</p>}
      <details className="dataDetails tradeBoxDetails">
        <summary>Atur harga manual, TP/SL & rasio risiko</summary>
      <div className="settingsGrid">
        <label>Arah posisi
          <select value={box.side} onChange={e=>setSide(e.target.value as TradeSide)}>
            <option value="long">Long / Buy</option><option value="short">Short / Sell</option>
          </select>
        </label>
        {([
          ["entry","Entry"],["takeProfit","Take Profit"],["stopLoss","Stop Loss"]
        ] as const).map(([field,label])=><label key={field}>{label}
          <input type="number" step="any" min="0.00000001"
            value={Number.isFinite(box[field])?box[field]:""}
            onChange={e=>update(field,Number(e.target.value))}/>
          <button type="button" onClick={()=>onPick(picking===field?null:field)}>
            {picking===field?"Batal pilih":"Pilih dari chart"}
          </button>
        </label>)}
      </div>

      {metrics?<div className="metrics">
        <div>Risk <strong>{metrics.riskPct.toFixed(2)}%</strong></div>
        <div>Reward <strong>{metrics.rewardPct.toFixed(2)}%</strong></div>
        <div>Risk : Reward <strong>1 : {metrics.ratio.toFixed(2)}</strong></div>
      </div>:<p className="message" role="alert">{error} — Koreksi harga untuk menampilkan kotak.</p>}
      <small>Seret pegangan ↕ langsung ke harga atau pilih harga dengan klik chart. Entry memindahkan TP/SL dengan jarak risiko tetap; TP dan SL bisa disesuaikan masing-masing. Alat simulasi, tidak membuka order.</small>
      </details>
    </>}
  </div>;
}
