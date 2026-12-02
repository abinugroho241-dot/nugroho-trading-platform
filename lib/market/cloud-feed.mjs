// Read-only market data; fixed HTTPS hosts, GET only, no order methods.
const BASE="https://api-fxpractice.oanda.com/v3";
const SYMBOL="XAU_USD";
export const SOURCE="oanda-practice-mid";
function candle(date,open,high,low,close){
 const ts=Date.parse(date);
 if(!Number.isFinite(ts)||ts%60000!==0||![open,high,low,close].every(x=>Number.isFinite(x)&&x>0)||low>Math.min(open,close)||high<Math.max(open,close))throw Error("INVALID_CANDLE");
 return {date:new Date(ts).toISOString(),open,high,low,close,volume:null};
}
function series(provider,rows,now){
 const m=new Map();
 for(const r of rows){if(Date.parse(r.date)+60000>now)throw Error("FUTURE_OR_OPEN_BAR");const old=m.get(r.date);if(old&&JSON.stringify(old)!==JSON.stringify(r))throw Error("INCONSISTENT_PAGE");m.set(r.date,r)}
 const candles=[...m.values()].sort((a,b)=>a.date.localeCompare(b.date));
 if(!candles.length)throw Error("EMPTY_SERIES");
 return {provider,symbol:"XAU/USD",interval:"1min",generatedAt:now,candles};
}
async function get(url,headers,request){
 const r=await request(url,{method:"GET",headers,signal:AbortSignal.timeout(15000),redirect:"error"});
 if(!r.ok)throw Error("MARKET_DATA_HTTP_"+r.status);
 return r.json();
}
export async function oandaFeed({account,token,bootstrap=false,now=Date.now(),request=fetch}={}){
 if(!account||!/^[0-9-]{8,40}$/.test(account)||!token)throw Error("OANDA_PRACTICE_CREDENTIALS_REQUIRED");
 const headers={Authorization:"Bearer "+token,Accept:"application/json","Accept-Datetime-Format":"RFC3339"};
 const rows=[];let to;
 for(let i=0;i<(bootstrap?3:1);i++){
  const p=new URLSearchParams({granularity:"M1",price:"M",count:bootstrap?"5000":"300",smooth:"false"});if(to)p.set("to",to);
  const j=await get(BASE+"/accounts/"+account+"/instruments/"+SYMBOL+"/candles?"+p,headers,request);
  if(j.instrument!==SYMBOL||j.granularity!=="M1"||!Array.isArray(j.candles))throw Error("WRONG_INSTRUMENT_OR_INTERVAL");
  const page=j.candles.filter(x=>x.complete===true).map(x=>candle(x.time,Number(x.mid?.o),Number(x.mid?.h),Number(x.mid?.l),Number(x.mid?.c))).sort((a,b)=>a.date.localeCompare(b.date));
  if(!page.length)break;
  const next=page[0].date;if(to&&next>=to)throw Error("PAGINATION_NOT_ADVANCING");to=next;rows.push(...page);
  if(bootstrap&&rows.length>=13000)break;
 }
 const result=series(SOURCE,rows,now);
 if(bootstrap&&result.candles.length<9000)throw Error("OANDA_HISTORY_INSUFFICIENT_"+result.candles.length);
 return {...result,candles:result.candles.slice(bootstrap?-12000:-300)};
}
export async function biquoteFeed({now=Date.now(),request=fetch}={}){
 const j=await get("https://biquote.io/api/XAUUSD/ohlc?interval=1m&limit=500",{Accept:"application/json"},request);
 if(j.symbol!=="XAUUSD"||j.interval!=="1m"||!Array.isArray(j.bars))throw Error("WRONG_INSTRUMENT_OR_INTERVAL");
 const rows=j.bars.filter(x=>x.isOpen!==true).map(x=>candle(x.openTime,x.open,x.high,x.low,x.close));
 return series("biquote",rows,now);
}
