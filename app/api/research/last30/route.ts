
import { parseGoldM1Archive, ARCHIVE_URL, SOURCE_PAGE } from "../../../../lib/market/sepaul-archive";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
type Bar={t:number,o:number,h:number,l:number,c:number};
type Prev={t:number,p:number};
const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const dateFmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const iso=(t:number)=>new Date(t*60000).toISOString();
const round=(x:number)=>Math.round(x*1e6)/1e6;
function clock(day:number,hh:number,mm:number){
 const guess=day*1440+hh*60+mm+300;
 const p=Object.fromEntries(fmt.formatToParts(new Date(guess*60000)).map(x=>[x.type,x.value]));
 const observed=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)/60000;
 return guess+(day*1440+hh*60+mm-observed);
}
type Trade={day:string,signalTime:string,entryTime:string,exitTime:string,previousCloseTime:string,prevClose:number,signalPrice:number,entry:number,exit:number,side:string,gross:number,net:number,stress:number,grossReturn:number,netReturn:number,stressReturn:number};
function summarize(ts:Trade[]){
 const s=(k:"gross"|"net"|"stress")=>{const v=ts.map(t=>t[k]);const gains=v.filter(x=>x>0).reduce((a,b)=>a+b,0),loss=-v.filter(x=>x<0).reduce((a,b)=>a+b,0);let eq=10000,peak=eq,dd=0;for(const x of v){eq+=x;peak=Math.max(peak,eq);dd=Math.max(dd,(peak-eq)/peak*100)}return {profit:round(gains-loss),wins:v.filter(x=>x>0).length,losses:v.filter(x=>x<0).length,profitFactor:loss?gains/loss:null,maxClosedDD:dd}};
 const r=ts.map(t=>t.netReturn),mean=r.length?r.reduce((a,b)=>a+b,0)/r.length:0,sd=r.length>1?Math.sqrt(r.reduce((a,b)=>a+(b-mean)**2,0)/(r.length-1)):0;
 return {n:ts.length,gross:s("gross"),net:s("net"),stress:s("stress"),meanNetReturn:mean,annualizedNetReturn:mean*252,annualizedNetSharpe:sd?Math.sqrt(252)*mean/sd:null};
}
function run(raw:Bar[],year:number,prior:Prev|null,ledger:boolean){
 const map=new Map(raw.map(b=>[b.t,b]));
 const first=Math.floor(raw[0].t/1440),last=Math.floor(raw.at(-1)!.t/1440);
 const trades:Trade[]=[],reasons:Record<string,number>={};
 const months=Array.from({length:12},(_,i)=>({month:year+"-"+String(i+1).padStart(2,"0"),observed:0,eligible:0,skipped:0}));
 const reject=(k:string)=>{reasons[k]=(reasons[k]??0)+1};
 for(let day=first;day<=last;day++){
 const date=new Date(day*86400000),dow=date.getUTCDay();if(dow===0||dow===6||date.getUTCFullYear()!==year)continue;
 const month=months[date.getUTCMonth()],key=date.toISOString().slice(0,10),t=clock(day,13,0),end=clock(day,13,30);
 // Confirm timestamps: preceding bar closes exactly at decision; entry next bar opens.
 const signal=map.get(t-1),entry=map.get(t),exit=map.get(end-1);
 if(!signal&&!entry&&!exit){reject("NO_SESSION_QUOTES");continue}
 month.observed++;
 const prev=prior;
 if(exit)prior={t:end,p:exit.c};else prior=null;
 if(!prev||t-prev.t>3*1440+60||t<=prev.t){reject("NO_RECENT_PREVIOUS_CLOSE");month.skipped++;continue}
 if(!signal||!entry||!exit){reject("MISSING_BOUNDARY");month.skipped++;continue}
 let full=true;for(let k=t;k<end;k++)if(!map.has(k)){full=false;break}
 if(!full){reject("MISSING_HOLD_MINUTE");month.skipped++;continue}
 const direction=signal.c>prev.p?1:-1,gross=direction*(exit.c-entry.o),net=gross-.42,stress=gross-.84;
 trades.push({day:key,signalTime:iso(t),entryTime:iso(t),exitTime:iso(end),previousCloseTime:iso(prev.t),prevClose:prev.p,signalPrice:signal.c,entry:entry.o,exit:exit.c,side:direction===1?"BUY":"SELL",gross:round(gross),net:round(net),stress:round(stress),grossReturn:gross/entry.o,netReturn:net/entry.o,stressReturn:stress/entry.o});month.eligible++;
 }
 const monthly=months.map(m=>{const ts=trades.filter(t=>t.day.startsWith(m.month));const firstDate=dateFmt.format(new Date(raw[0].t*60000)),lastDate=dateFmt.format(new Date(raw.at(-1)!.t*60000));const coverage=m.month<firstDate.slice(0,7)||m.month>lastDate.slice(0,7)?"NO_DATA":m.month===firstDate.slice(0,7)&&Number(firstDate.slice(8))>4||m.month===lastDate.slice(0,7)&&Number(lastDate.slice(8))<new Date(Date.UTC(year,Number(m.month.slice(5)),0)).getUTCDate()-4?"PARTIAL":"SPAN_OK_GAPS_UNAUDITED";return {...m,coverage,...summarize(ts)}});
 return {year,bars:raw.length,first:iso(raw[0].t),last:iso(raw.at(-1)!.t),prior,reasons,...summarize(trades),monthly,...(ledger?{trades}:{}),dailyNet:trades.map(t=>[t.day,t.net])};
}
function validateState(q:URLSearchParams):Prev|null{if(!q.has("prevT")&&!q.has("prevP"))return null;const t=Number(q.get("prevT")),p=Number(q.get("prevP"));if(!Number.isInteger(t)||t<=0||!Number.isFinite(p)||p<=0)throw Error("INVALID_PREVIOUS_CLOSE");return {t,p}}
function lab(){return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Last 30-Minute Momentum</title><style>body{font:16px system-ui;background:#101827;color:#edf4fc;max-width:1000px;margin:35px auto;padding:20px}button,select{font:inherit;padding:10px;color:inherit;background:#233d62;border:1px solid #526780;border-radius:6px}table{border-collapse:collapse;width:100%}td,th{padding:7px;text-align:right;border-bottom:1px solid #3b4a5c}pre{white-space:pre-wrap}a{color:#94c5ff}</style><h1>Last 30-Minute Momentum — NTP Research</h1><p>XAUUSD proxy · 13:00–13:30 New York · 1 oz fixed · biaya 0 / 0.42 / 0.84 USD per oz · simulasi tanpa SL/TP.</p><select id="period"><option value="group=2020-2025">2020–2025</option><option value="group=2004-2009">2004–2009</option><option value="group=2010-2014">2010–2014</option><option value="group=2015-2019">2015–2019</option><option value="year=2026">2026 parsial</option><option value="year=2025">Sepaul 2025</option></select> <button id="run">Backtest</button> <button id="download" disabled>Export JSON</button><p id="status"></p><div id="result"></div><script>const $=x=>document.getElementById(x);let data;$("run").onclick=async()=>{ $("run").disabled=true;$("status").textContent="Menghitung data asli...";$("result").replaceChildren();try{const r=await fetch("?"+$("period").value+"&ledger=1");data=await r.json();if(!r.ok)throw Error(data.error);const table=document.createElement("table");const h=table.insertRow();["Bulan","Cakupan","Trade","Gross USD","Net USD","Stress USD"].forEach(s=>{const th=document.createElement("th");th.textContent=s;h.append(th)});for(const y of data.results||[data])for(const m of y.monthly||[]){const row=table.insertRow();[m.month,m.coverage,m.n,m.gross.profit,m.net.profit,m.stress.profit].forEach(v=>row.insertCell().textContent=m.coverage==="NO_DATA"&&typeof v==="number"?"—":String(v))}$("result").append(table);$("status").textContent="Selesai.";$("download").disabled=false}catch(e){$("status").textContent="ERROR "+e.message}finally{$("run").disabled=false}};$("download").onclick=()=>{const a=document.createElement("a"),u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));a.href=u;a.download="last30.json";a.click();URL.revokeObjectURL(u)};</script></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})}
import { unzipSync,strFromU8 } from "fflate";
import { createHash } from "node:crypto";
const GROUPS:Record<string,string>={"2004-2009":"0446541d9b47dc7045cd5e805b34c1a80742bf61dee3dfee4e5ba880e0c5efec","2010-2014":"c04816fa83e14ebb5a8e0ad80feb9d8a20df18ef0b8f38dd81f654f8754b169a","2015-2019":"860a11ba5e6d08089275e257b8e653df3cb7ffbc6fb24aade3dbbf842017e9cf","2020-2025":"8d5da4d163380ae72065100f4b1f01fb189aee7276aa7f40b1a51d240208b9e0"};
function parseRows(csv:string,year:number,reference:boolean):Bar[]{
 const rows=csv.replace(/^\uFEFF/,"").split(/\r?\n/),cols=rows.shift()!.split(",").map(s=>s.trim().replaceAll('"',"").toLowerCase()),idx=(s:string)=>cols.indexOf(s);
 const ti=idx(reference?"timestamp":"time"),oi=idx("open"),hi=idx("high"),li=idx("low"),ci=idx("close"),di=idx("datetime_utc");
 if([ti,oi,hi,li,ci].some(i=>i<0)||reference&&di<0)throw Error("UNEXPECTED_CSV_SCHEMA");
 const out:Bar[]=[];for(const row of rows){if(!row.trim())continue;const p=row.split(","),ts=p[ti]?.trim().replaceAll('"',"");
 if(!reference&&!ts.startsWith(String(year)+"-"))continue;
 const ms=reference?Number(ts):Date.parse(ts.replace(" ","T")+"Z");if(!Number.isFinite(ms)||ms%60000!==0||new Date(ms).getUTCFullYear()!==year)throw Error("INVALID_TIMESTAMP");
 if(reference){const t=p[di].trim().replaceAll('"',"").replace(" ","T");if(Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(t)?t:t+"Z")!==ms)throw Error("TIMESTAMP_MISMATCH")}
 const o=Number(p[oi]),h=Number(p[hi]),l=Number(p[li]),c=Number(p[ci]);if(![o,h,l,c].every(Number.isFinite)||!(0<l&&l<=Math.min(o,c)&&Math.max(o,c)<=h))throw Error("INVALID_OHLC");out.push({t:ms/60000,o,h,l,c})}
 return out;
}
function validate(raw:Bar[]){if(!raw.length)throw Error("NO_DATA");let gaps=0;for(let i=1;i<raw.length;i++){if(raw[i].t<=raw[i-1].t)throw Error("DUPLICATE_OR_UNSORTED_TIMESTAMP");if(raw[i].t-raw[i-1].t>5)gaps++}return {duplicates:0,gapsOver5Min:gaps}}
async function referenceGroup(group:string,prior:Prev|null,ledger:boolean){
 const expected=GROUPS[group];if(!expected)throw Error("UNKNOWN_REFERENCE_GROUP");
 const url="https://codeload.github.com/parshant65-lang/Gold-XAUUSD-1m-"+group+"-Historical-Data/zip/refs/heads/main";
 const res=await fetch(url,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!res.ok)throw Error("REFERENCE_HTTP_"+res.status);
 const zip=new Uint8Array(await res.arrayBuffer());if(zip.byteLength>250*1024*1024)throw Error("REFERENCE_ARCHIVE_TOO_LARGE");
 const hash=createHash("sha256").update(zip).digest("hex");if(hash!==expected)throw Error("REFERENCE_SHA256_MISMATCH");
 let extracted=0;const skippedCSV:string[]=[];let allCSV=0;const files=unzipSync(zip,{filter(info){if(/\.csv$/i.test(info.name))allCSV++;const ok=/\/XAUUSD_1m_\d{4}-\d{2}-\d{2}\.csv$/i.test(info.name);if(!ok&&/\.csv$/i.test(info.name))skippedCSV.push(info.name);if(ok){extracted+=info.originalSize;if(extracted>500*1024*1024)throw Error("EXTRACTED_LIMIT")}return ok}});
 const keys=Object.keys(files).sort();if(!keys.length)throw Error("REFERENCE_NO_CSV");
 const [first,last]=group.split("-").map(Number);const results=[];for(let year=first;year<=last;year++){const raw:Bar[]=[];for(const k of keys){if(k.includes("/XAUUSD_1m_"+year+"-"))for(const bar of parseRows(strFromU8(files[k]),year,true))raw.push(bar)}
 if(!raw.length){results.push({year,status:"NO_DATA"});continue}
 const audit=validate(raw);const r=run(raw,year,prior,ledger);prior=r.prior;results.push({status:"PASS",audit,...r});}
 return {status:"PASS",version:"Last30 V1.0",source:url,archiveSha256:hash,group,prior,results};
}
async function partial2026(ledger:boolean){
 const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);
 const zip=new Uint8Array(await r.arrayBuffer()),files=unzipSync(zip,{filter(i){return /(?:^|\/)xauusd_m1\.csv$/i.test(i.name)&&i.originalSize<350*1024*1024}}),key=Object.keys(files)[0];if(!key)throw Error("NO_M1_CSV");
 const raw=parseRows(strFromU8(files[key]),2026,false).filter(b=>b.t<Date.UTC(2026,11,3)/60000);const audit=validate(raw);
 return {status:"PASS",version:"Last30 V1.0",source:SOURCE_PAGE,partial:true,audit,...run(raw,2026,null,ledger)};
}


export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/last30-momentum-research")return Response.json({error:"PREVIEW_ONLY"},{status:403});
 const q=new URL(request.url).searchParams,ledger=q.get("ledger")==="1";
 if(q.get("view")==="1")return lab();
 const limitations=["COMEX GC reference schedule adapted to spot/CFD XAUUSD; not original futures replication","America/New_York civil timezone including DST; historical exchange hours and holidays not independently audited","Exact minute boundary and complete holding-window required; skipped missing sessions; prior close at most 3 days plus one hour old","1 oz fixed, no stop, no leverage simulation, no swap/commission beyond fixed all-in costs; no live orders","2004–2025 reference feed and separate 2026 Sepaul feed; prior close reset at source transition"];
 try{const group=q.get("group");if(group)return Response.json({...await referenceGroup(group,validateState(q),ledger),limitations});if(q.get("year")==="2026")return Response.json({...await partial2026(ledger),limitations});
 const year=Number(q.get("year")??2025);if(!Number.isInteger(year)||year<2021||year>2025)return Response.json({error:"INVALID_YEAR"},{status:400});
 const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);const data=parseGoldM1Archive(new Uint8Array(await r.arrayBuffer()),year);const raw=data.series.candles.map(c=>({t:Date.parse(c.date)/60000,o:c.open,h:c.high,l:c.low,c:c.close}));validate(raw);
 return Response.json({status:"PASS",version:"Last30 V1.0",source:SOURCE_PAGE,limitations,...run(raw,year,null,ledger)});
 }catch(e){return Response.json({status:"ERROR",error:e instanceof Error?e.message:"UNKNOWN"},{status:502})}
}
