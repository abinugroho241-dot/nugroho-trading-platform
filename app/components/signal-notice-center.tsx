"use client";
import {useEffect,useRef,useState} from "react";
import {freshNotices,noticeFormat,TEST_NOTICE,type NoticeEvent} from "../../lib/alerts/notice-format";
import type {ESEView} from "./use-live-ese";
export default function SignalNoticeCenter({view,showTest,closeTest}:{view:ESEView;showTest:boolean;closeTest:()=>void}){
 const seen=useRef(new Set<string>());
 const [queue,setQueue]=useState<NoticeEvent[]>([]);
 const [copied,setCopied]=useState(false);
 useEffect(()=>{
  const incoming=freshNotices(view.status,view.newEvents,seen.current,Date.now());
  if(incoming.length)setQueue(old=>[...old,...incoming].slice(-20));
 },[view.status,view.newEvents]);
 const event=showTest?TEST_NOTICE:queue[0];
 if(!event)return null;
 const formatted=noticeFormat(event,showTest);
 function close(){setCopied(false);if(showTest)closeTest();else setQueue(old=>old.slice(1))}
 return <aside className="ntpSignalToast" role="status" aria-label={formatted.title}>
  <div className="ntpSignalHead"><strong>{showTest?"TEST HISTORIS":"SIMULASI LIVE · ESE"}</strong><button type="button" aria-label="Tutup notifikasi" onClick={close}>×</button></div>
  <h3 className={event.kind==="BUY"||event.kind==="TP"?"up":"down"}>{event.kind} XAUUSD M1</h3>
  <small>NHC Scalping V1.3 ESE</small>
  <dl>{formatted.fields.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  <p>{formatted.description}</p>
  <button type="button" onClick={()=>{void navigator.clipboard.writeText(formatted.text).then(()=>setCopied(true)).catch(()=>setCopied(false))}}>{copied?"Tersalin":"Salin format notifikasi"}</button>
  {showTest&&<small>Pengujian tampilan saja — tidak mengirim email dari NTP.</small>}
 </aside>;
}
