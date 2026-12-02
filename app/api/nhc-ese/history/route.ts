import {unzipSync,strFromU8} from "fflate";
import {createHash} from "node:crypto";
import {ARCHIVE_URL,SOURCE_PAGE,SOURCE_LICENSE} from "../../../../lib/market/sepaul-archive";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const LIMIT=30000;
const SHA="ef24df726a5bf132f2e481bbb2b68a0a2fc446399a4129607ada50f1252dc2c8";
export async function GET(){
  if(process.env.VERCEL_ENV!=="preview" || process.env.VERCEL_GIT_COMMIT_REF!=="feature/nhc-ese-research")
    return Response.json({error:"PREVIEW_ONLY"},{status:403});
  try {
    const res=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(40000),cache:"no-store"});
    if(!res.ok)throw Error("ARCHIVE_HTTP_"+res.status);
    const bytes=new Uint8Array(await res.arrayBuffer());
    if(bytes.length<100||bytes.length>65*1024*1024)throw Error("ARCHIVE_SIZE");
    const sha=createHash("sha256").update(bytes).digest("hex");
    if(sha!==SHA)throw Error("ARCHIVE_CHANGED");
    const files=unzipSync(bytes,{filter:i=>/(?:^|\/)xauusd_m1\.csv$/i.test(i.name)&&i.originalSize<350*1024*1024});
    const name=Object.keys(files).find(n=>/(?:^|\/)xauusd_m1\.csv$/i.test(n));
    if(!name)throw Error("CSV_MISSING");
    const csv=strFromU8(files[name]),head=csv.slice(0,csv.indexOf("\n")).trim().split(",").map(s=>s.trim().replaceAll('"',"").toLowerCase());
    const ix=["time","open","high","low","close"].map(n=>head.indexOf(n));
    if(ix.some(i=>i<0))throw Error("CSV_HEADER");
    // Tail extraction limits memory and response size. Validate every selected row.
    let end=csv.length;const rows:string[]=[];
    while(end>0&&rows.length<LIMIT){
      const sep=csv.lastIndexOf("\n",end-1),line=csv.slice(sep+1,end).trim();end=sep;
      if(line&&sep>=0)rows.push(line);
    }
    rows.reverse();let prev=-Infinity;
    const result=rows.map(line=>{
      const a=line.split(","),raw=a[ix[0]].trim().replaceAll('"',"");
      const m=Date.parse(raw.replace(" ","T")+"Z");
      const [o,h,l,c]=ix.slice(1).map(i=>Number(a[i]));
      if(!Number.isFinite(m)||m%60000!==0||m<=prev||![o,h,l,c].every(Number.isFinite)||!(l>0&&l<=Math.min(o,c)&&h>=Math.max(o,c)))throw Error("INVALID_OHLC");
      prev=m;return [m,o,h,l,c].join(",");
    });
    if(result.length!==LIMIT)throw Error("INCOMPLETE_SAMPLE");
    return new Response("timestamp,open,high,low,close\n"+result.join("\n")+"\n",{headers:{"Content-Type":"text/csv; charset=utf-8","Cache-Control":"public, max-age=3600, s-maxage=86400","X-Data-Source":SOURCE_PAGE,"X-Data-License":SOURCE_LICENSE,"X-Archive-SHA256":sha,"X-Candle-Count":String(result.length)}});
  }catch(e){
    console.error("NHC_ESE_HISTORY",e);
    return Response.json({error:"Arsip historis belum tersedia. Gunakan impor CSV manual."},{status:502,headers:{"Cache-Control":"no-store"}});
  }
}
