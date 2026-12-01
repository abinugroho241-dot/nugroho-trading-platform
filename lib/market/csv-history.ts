import type {Candle,Interval,HistoricalSeries,AssetClass} from "./types";
const maxRows=600000;
function cells(line:string,sep:string):string[]{const out:string[]=[];let val="",quoted=false;for(let i=0;i<line.length;i++){const x=line[i];if(x==='"'){if(quoted&&line[i+1]==='"'){val+='"';i++}else quoted=!quoted}else if(x===sep&&!quoted){out.push(val.trim());val=""}else val+=x}if(quoted)throw Error("Unclosed CSV quote");out.push(val.trim());return out;}
function utcStamp(raw:string,interval:Interval):string{
 let text=raw.trim();
 const dmy=text.match(/^(\d{2})\.(\d{2})\.(\d{4})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?(?:\s*GMT([+-]\d{4}))?$/i);
 if(dmy){const [,d,m,y,t,ms,zone]=dmy;text=y+"-"+m+"-"+d+"T"+t+(ms?"."+ms.padEnd(3,"0"):"")+(zone?zone.slice(0,3)+":"+zone.slice(3):"Z")}
 else text=text.replace(" ","T");
 if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/i.test(text))throw Error("Unsupported timestamp");
 if(!text.includes("T"))text+="T00:00:00Z";else if(!/(Z|[+-]\d{2}:\d{2})$/i.test(text))text+="Z";
 const date=new Date(text);if(!Number.isFinite(date.valueOf()))throw Error("Invalid timestamp");
 const iso=date.toISOString();return ["1d","1w","1mo"].includes(interval)?iso.slice(0,10):iso;
}
function numeric(v:string|undefined){if(v===undefined||!v.trim())throw Error("Missing price");const n=Number(v);if(!Number.isFinite(n))throw Error("Invalid price");return n;}
export function parseHistoryCSV(text:string,meta:{asset:AssetClass;symbol:string;interval:Interval;exchange?:string}):HistoricalSeries{
 const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(l=>l.trim());
 if(lines.length<2||lines.length-1>maxRows)throw Error("CSV requires 1–600,000 rows; use one year per file.");
 const sep=lines[0].includes("\t")?"\t":lines[0].includes(";")?";":",";
 const header=cells(lines[0],sep).map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,""));
 const index=(...keys:string[])=>header.findIndex(x=>keys.includes(x));
 const dateIndex=index("timestamp","datetime","gmttime","time","date","opentime"),timeIndex=index("time"),dateOnly=index("date");
 const oi=index("open","o"),hi=index("high","h"),li=index("low","l"),ci=index("close","c"),vi=index("volume","realvolume");
 if([dateIndex,oi,hi,li,ci].some(i=>i<0))throw Error("Header must contain timestamp/date, open, high, low, close");
 const result:Candle[]=[],seen=new Set<string>();
 const intraday=!["1d","1w","1mo"].includes(meta.interval);
 for(let i=1;i<lines.length;i++){try{
  const r=cells(lines[i],sep);const stamp=dateOnly>=0&&timeIndex>=0&&timeIndex!==dateOnly?r[dateOnly]+" "+r[timeIndex]:r[dateIndex];
  if(intraday&&!/[ T]\d{2}:\d{2}/.test(stamp))throw Error("Intraday timestamps require time");
  const date=utcStamp(stamp,meta.interval),open=numeric(r[oi]),high=numeric(r[hi]),low=numeric(r[li]),close=numeric(r[ci]),volume=meta.asset==="stock"&&vi>=0&&r[vi]?.trim()?numeric(r[vi]):null;
  if(seen.has(date))throw Error("Duplicate timestamp");seen.add(date);
  if(low<=0||high<Math.max(open,low,close)||low>Math.min(open,close)||volume!==null&&volume<0)throw Error("Invalid OHLC");
  result.push({date,open,high,low,close,volume});
 }catch(e){throw Error("CSV row "+(i+1)+": "+(e instanceof Error?e.message:"invalid row"))}}
 result.sort((a,b)=>a.date.localeCompare(b.date));
 return {provider:"user-import",asset:meta.asset,symbol:meta.symbol.toUpperCase(),interval:meta.interval,exchange:meta.exchange,timezone:"UTC (assumed if absent)",dataType:intraday?"HISTORICAL_INTRADAY":meta.interval==="1w"?"HISTORICAL_WEEKLY":meta.interval==="1mo"?"HISTORICAL_MONTHLY":"END_OF_DAY",candles:result,imported:true};
}
