"use client";
import {eseTime,type ESEView} from "./use-live-ese";
const labels:Record<string,string>={STARTING:"Memulai monitor",WARMING_UP:"Mengumpulkan histori",ARMED_FLAT:"Siap • posisi awal kosong",MONITORING_SIMULATION:"Monitoring simulasi",GAP_BLOCKED:"Ditahan • celah data",STALE_FEED:"Ditahan • feed kedaluwarsa",CONFIRMED_REVISION:"Ditahan • revisi data",CAPACITY_LIMIT:"Ditahan • batas penyimpanan",OTHER_TAB:"Tab lain sedang mengumpulkan",ERROR:"Monitor bermasalah"};
const price=(x:number)=>x.toFixed(3);
export default function ESELivePanel({view,compact=false,provider="biquote"}:{view:ESEView;compact?:boolean;provider?:string}){
 const active=["ARMED_FLAT","MONITORING_SIMULATION"].includes(view.status),p=view.position;
 return <section className={"eseLivePanel"+(compact?" compact":"")} aria-label="NTP live signal engine">
  <div className="eseLiveHeading"><strong>LIVE SIGNAL ENGINE</strong><span className={active?"up":"amber"}>{labels[view.status]??view.status}</span></div>
  <small>XAUUSD · M1 · {provider} · simulasi, bukan order broker</small>
  <div className="eseWarmup"><span>{view.bars.toLocaleString("id-ID")} / 9.000 M1</span><span>{view.h1} / 150 H1</span></div>
  <progress max={9000} value={Math.min(view.bars,9000)} aria-label="Kemajuan warm-up"/>
  <small>{view.last!==null?"Candle terkonfirmasi: "+eseTime(view.last+1):"Menunggu candle terkonfirmasi"}</small>
  {view.status==="WARMING_UP"&&<p>Sinyal ditahan hingga data sumber yang sama mencukupi. Biarkan NTP terbuka agar histori terkumpul.</p>}
  {view.status==="GAP_BLOCKED"&&<p>Candle setelah aktivasi tidak lengkap. Sinyal ditahan hingga celah terisi; posisi terakhir bukan status broker.</p>}
  {view.status==="CONFIRMED_REVISION"&&<p>Provider merevisi candle yang sudah diproses. Monitor ditahan untuk audit; tidak mengubah riwayat sinyal.</p>}
  {view.error&&view.status==="ERROR"&&<small>{view.error}</small>}
  {p?<div className="esePosition"><strong className={p.side===1?"up":"down"}>{p.side===1?"BUY":"SELL"} · {active?"SIMULATION":"LAST KNOWN"}</strong><dl><dt>Entry</dt><dd>{price(p.entry)}</dd><dt>TP</dt><dd className="up">{price(p.tp)}</dd><dt>SL</dt><dd className="down">{price(p.sl)}</dd></dl></div>:<p>{active?"Tidak ada posisi simulasi terbuka. Menunggu sinyal valid.":"Belum ada posisi live tervalidasi."}</p>}
  <div className="eseHistory"><h4>RIWAYAT SINYAL</h4>{view.events.length===0?<small>Belum ada sinyal setelah aktivasi.</small>:view.events.slice(-(compact?3:20)).reverse().map(e=><div key={e.id} className="eseEvent"><strong className={e.kind==="BUY"||e.kind==="TP"?"up":"down"}>{e.kind}</strong><span>{price(e.exit??e.entry)}</span><small>{eseTime(e.minute)} · {e.fresh?"terdeteksi saat live":"replay"}</small></div>)}</div>
  <small>{provider==="biquote"?"Monitor browser: berjalan saat browser aktif.":"Monitor cloud: status berdasarkan heartbeat server."} TP/SL simulasi menggunakan OHLC, bukan fill broker.</small>
 </section>
}
