import {getHistoricalRates} from "dukascopy-node";
import {normalizeDukascopy} from "../../../../../lib/market/dukascopy-normalize";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const json=(body:unknown,status:number)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const valid=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  !Number.isNaN(Date.parse(value+"T00:00:00Z"));

export async function GET(req:Request){
  if(process.env.VERCEL_ENV!=="preview"||
    process.env.VERCEL_GIT_COMMIT_REF!=="feature/market-data-engine") {
      return json({status:"NOT CONNECTED",error:"PREVIEW_ONLY"},403);
  }
  if(!process.env.NTP_ACCESS_TOKEN){
    return json({status:"NOT CONNECTED",error:"OWNER_ACCESS_NOT_CONFIGURED"},503);
  }
  const p=new URL(req.url).searchParams;
  const symbol=(p.get("symbol")||"XAU/USD").toUpperCase().replace("/","");
  const date=p.get("date")||"";
  const side=p.get("side")||"bid";
  if(symbol!=="XAUUSD"||!valid(date)||!["bid","ask"].includes(side)){
    return json({status:"ERROR",error:"INVALID_RESEARCH_QUERY"},400);
  }
  const from=date+"T00:00:00.000Z";
  const start=Date.parse(from);
  const now=new Date();
  const latestCompleteDay=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  if(start< Date.UTC(2003,4,5)||start>=latestCompleteDay){
    return json({status:"ERROR",error:"RESEARCH_DAY_NOT_CLOSED"},400);
  }
  const to=new Date(start+86400000).toISOString();
  try{
    const records=await getHistoricalRates({
      instrument:"xauusd",
      dates:{from:new Date(from),to:new Date(to)},
      timeframe:"m1",format:"json",priceType:side as "bid"|"ask",
      volumes:false,ignoreFlats:true,batchSize:4,pauseBetweenBatchesMs:300,
      retryCount:1,pauseBetweenRetriesMs:500,failAfterRetryCount:true,
      useCache:false
    });
    const candles=normalizeDukascopy(records,from,to);
    return json({
      status:"CONNECTED",provider:"dukascopy",symbol:"XAU/USD",interval:"1min",
      from,to,priceType:side,observations:candles.length,
      note:"Historical broker bid/ask quotes; not an exchange consolidated price. Zero observations may reflect market closure or missing coverage.",
      candles
    },200);
  }catch(error){
    const msg=error instanceof Error?error.message:"UNKNOWN_UPSTREAM_ERROR";
    const safe=msg.split("https://").join("[UPSTREAM]").split("http://").join("[UPSTREAM]").slice(0,240);
    console.error("NTP_DUKASCOPY_HISTORY",error instanceof Error?error.name:"Unknown",safe);
    return msg.includes("status 202")
      ? json({status:"NOT CONNECTED",error:"HISTORICAL_PROVIDER_CHALLENGE"},503)
      : json({status:"ERROR",error:"DUKASCOPY_HISTORY_UNAVAILABLE"},502);
  }
}
