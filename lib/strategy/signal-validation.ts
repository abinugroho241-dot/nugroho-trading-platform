import type {Candle} from "../market/types";
export type Action="BUY"|"SELL"|"BUY EXIT"|"SELL EXIT";
export type Fill={time:number;action:Action;price:number};
export type Difference={kind:"MISSING"|"EXTRA"|"PRICE_MISMATCH";reference?:Fill;actual?:Fill};
export type Validation={status:"ZERO_MISS"|"MISMATCH"|"NOT_VERIFIED";reference:number;actual:number;matched:number;missing:number;extra:number;priceMismatch:number;differences:Difference[];blockers:string[]};
export function readCsv(text:string):string[][]{
 if(text.length>12000000)throw Error("CSV terlalu besar (maksimal 12 MB)");
 text=text.replace(/^\uFEFF/,"");
 const rows:string[][]=[];let row:string[]=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted}
  else if(!quoted&&ch===","){row.push(field.trim());field=""}
  else if(!quoted&&(ch==="\n"||ch==="\r")){if(ch==="\r"&&text[i+1]==="\n")i++;row.push(field.trim());if(row.some(Boolean))rows.push(row);row=[];field=""}
  else field+=ch;
 }
 if(quoted)throw Error("CSV: kutip tidak ditutup");
 row.push(field.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length<2)throw Error("CSV kosong atau tanpa baris data");
 return rows;
}
const heading=(s:string)=>s.toLowerCase().replace(/\s+/g," ").trim();
function columns(rows:string[][],aliases:string[][]):number[]{
 const headers=rows[0].map(heading);
 const indexes=aliases.map(a=>headers.findIndex(h=>a.includes(h)));
 if(indexes.some(i=>i<0))throw Error("Kolom CSV tidak ditemukan: "+aliases.filter((_,i)=>indexes[i]<0).map(a=>a[0]).join(", "));
 return indexes;
}
export function parseTime(s:string,zone:"UTC"|"WIB"):number{
 let ms:number;
 if(/^\d{10}$/.test(s))ms=Number(s)*1000;
 else if(/^\d{13}$/.test(s))ms=Number(s);
 else {
  if(!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(s))throw Error("Format waktu harus ISO/Unix: "+s);
  const iso=s.replace(" ","T");ms=Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso)?iso:iso+(zone==="WIB"?"+07:00":"Z"));
 }
 if(!Number.isFinite(ms)||ms%1000!==0)throw Error("Waktu tidak valid: "+s);
 return ms/1000;
}
function price(s:string):number{
 if(!/^\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s))||Number(s)<=0)throw Error("Harga tidak valid (gunakan titik desimal): "+s);
 return Number(s);
}
export function parseReferenceCandles(csv:string,zone:"UTC"|"WIB"):Candle[]{
 const rows=readCsv(csv),[t,o,h,l,c]=columns(rows,[["time","date","datetime","date and time"],["open"],["high"],["low"],["close"]]);
 const vi=rows[0].map(heading).indexOf("volume");
 const data=rows.slice(1).map((r,i)=>{
  const time=parseTime(r[t]??"",zone),open=price(r[o]??""),high=price(r[h]??""),low=price(r[l]??""),close=price(r[c]??"");
  if(high<Math.max(open,close,low)||low>Math.min(open,close,high))throw Error("OHLC tidak valid baris "+(i+2));
  const v=vi>=0&&r[vi]!==""?Number(r[vi]):null;
  if(v!==null&&(!Number.isFinite(v)||v<0))throw Error("Volume tidak valid baris "+(i+2));
  return {date:new Date(time*1000).toISOString(),open,high,low,close,volume:v};
 }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 if(data.length<10||data.length>5000)throw Error("Validasi Pine memerlukan 10–5.000 candle. Tidak dipotong otomatis.");
 for(let i=1;i<data.length;i++)if(data[i].date===data[i-1].date)throw Error("Timestamp candle duplikat: "+data[i].date);
 return data;
}
export function parseReferenceFills(csv:string,zone:"UTC"|"WIB"):Fill[]{
 const rows=readCsv(csv),headers=rows[0].map(heading);
 const [t,a]=columns(rows,[["time","date and time","date/time","datetime","date"],["action","type"]]);
 const p=headers.findIndex(h=>h==="price"||/^price [a-z]{3}$/.test(h));
 if(p<0)throw Error("Kolom price / Price USD tidak ditemukan");
 const types:Record<string,Action>={"buy":"BUY","sell":"SELL","buy exit":"BUY EXIT","sell exit":"SELL EXIT","entry long":"BUY","long entry":"BUY","entry short":"SELL","short entry":"SELL","exit long":"BUY EXIT","long exit":"BUY EXIT","exit short":"SELL EXIT","short exit":"SELL EXIT"};
 const data=rows.slice(1).map((r,i)=>{
  const action=types[heading(r[a]??"")];
  if(!action)throw Error("Jenis transaksi tidak dikenali baris "+(i+2)+": "+r[a]);
  if(headers.includes("signal")&&heading(r[headers.indexOf("signal")]??"")==="open")throw Error("Ekspor mencakup placeholder posisi terbuka. Gunakan daftar fill aktual lengkap, bukan exit hipotetis.");
  return {time:parseTime(r[t]??"",zone),action,price:price(r[p]??"")};
 });
 return data.sort((a,b)=>a.time-b.time);
}
export function validateFills(reference:Fill[],actual:Fill[],blockers:string[]=[]):Validation{
 const buckets=new Map<string,Fill[]>();
 const key=(f:Fill)=>f.time+"|"+f.action;
 for(const f of actual){const k=key(f);buckets.set(k,[...(buckets.get(k)??[]),f])}
 let matched=0,missing=0,extra=0,priceMismatch=0;
 const differences:Difference[]=[];
 // Match exact prices first, including repeated fills on the same bar.
 const unmatched:Fill[]=[];
 for(const r of reference){
  const b=buckets.get(key(r))??[];
  const exact=b.findIndex(v=>Math.abs(v.price-r.price)<1e-8);
  if(exact>=0){b.splice(exact,1);matched++}else unmatched.push(r);
 }
 for(const r of unmatched){
  const b=buckets.get(key(r))??[],a=b.shift();
  if(a){priceMismatch++;differences.push({kind:"PRICE_MISMATCH",reference:r,actual:a})}
  else{missing++;differences.push({kind:"MISSING",reference:r})}
 }
 for(const b of buckets.values())for(const a of b){extra++;differences.push({kind:"EXTRA",actual:a})}
 const reasons=[...blockers];
 if(!reference.length)reasons.push("Tidak ada fill referensi; hasil kosong bukan Zero Miss.");
 if(!reference.some(f=>f.action==="BUY"||f.action==="SELL")||!reference.some(f=>f.action.endsWith("EXIT")))reasons.push("Referensi harus mencakup entry dan exit aktual.");
 return {status:missing||extra||priceMismatch?"MISMATCH":reasons.length?"NOT_VERIFIED":"ZERO_MISS",reference:reference.length,actual:actual.length,matched,missing,extra,priceMismatch,differences:differences.sort((a,b)=>(a.reference??a.actual)!.time-(b.reference??b.actual)!.time),blockers:reasons};
}
