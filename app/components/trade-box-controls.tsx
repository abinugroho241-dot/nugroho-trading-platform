"use client";
import {validateTradeBox,suggestedTradeBox,type TradeBox,type TradeSide} from "../../lib/chart/trade-box";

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
  const update=(field:Field,value:number)=>{if(box&&Number.isFinite(value))onChange({...box,[field]:value})};
  const setSide=(side:TradeSide)=>{if(box){onChange(suggestedTradeBox(box.entry,side));onPick(null)}};
  return <div className="tradeBoxPanel">
    <div className="controls">
      <strong>Box TP / SL — Risk / Reward</strong>
      {box?<button type="button" onClick={()=>{onChange(null);onPick(null)}}>Hapus box</button>:
        <button className="primary" type="button" disabled={!lastClose||lastClose<=0} onClick={()=>{
          if(lastClose)onChange(suggestedTradeBox(lastClose));
        }}>+ Tambah Box TP/SL</button>}
    </div>
    {!box?<p>Tambahkan kotak risiko/imbalan ke grafik XAU/USD atau simbol lain. Ini alat gambar dan perencanaan, bukan order broker.</p>:<>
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
      {picking?<p className="message">Klik grafik pada harga untuk menentukan {picking==="takeProfit"?"Take Profit":picking==="stopLoss"?"Stop Loss":"Entry"}.</p>:null}
      {metrics?<div className="metrics">
        <div>Risk <strong>{metrics.riskPct.toFixed(2)}%</strong></div>
        <div>Reward <strong>{metrics.rewardPct.toFixed(2)}%</strong></div>
        <div>Risk : Reward <strong>1 : {metrics.ratio.toFixed(2)}</strong></div>
      </div>:<p className="message" role="alert">{error} — Koreksi harga untuk menampilkan kotak.</p>}
      <small>Hijau = area target. Merah = area stop-loss. Klik “Pilih dari chart” untuk mengatur level, atau ubah angka secara manual. Area mengikuti skala harga pada chart saat di-zoom. Tidak ada order yang dikirim.</small>
    </>}
  </div>;
}
