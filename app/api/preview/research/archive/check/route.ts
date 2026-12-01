import {parseGoldM1Archive,ARCHIVE_URL,SOURCE_PAGE,SOURCE_LICENSE} from "../../../../../../lib/market/sepaul-archive";
import {auditHistory} from "../../../../../../lib/market/history-audit";
import {backtest} from "../../../../../../lib/strategy/backtest";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
function result(payload:unknown,status=200){
  return Response.json(payload,{status,headers:{"Cache-Control":"private, no-store"}});
}
export async function GET(request:Request){
  if(process.env.VERCEL_ENV!=="preview"||
     process.env.VERCEL_GIT_COMMIT_REF!=="feature/market-data-engine")
    return result({status:"NOT CONNECTED",error:"PREVIEW_ONLY"},403);
  if(!process.env.NTP_ACCESS_TOKEN)
    return result({status:"NOT CONNECTED",error:"OWNER_ACCESS_NOT_CONFIGURED"},503);
  const year=Number(new URL(request.url).searchParams.get("year")||"2025");
  if(!Number.isInteger(year)||year<2021||year>2025)
    return result({status:"ERROR",error:"INVALID_YEAR"},400);
  try{
    const response=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});
    if(!response.ok)throw Error("ARCHIVE_HTTP_"+response.status);
    const zip=new Uint8Array(await response.arrayBuffer());
    const dataset=parseGoldM1Archive(zip,year);
    const candles=dataset.series.candles;
    if(candles.length<150000)throw Error("YEAR_DATA_INCOMPLETE");
    const audit=auditHistory(candles,"1min");
    const research=backtest(candles,5,10,10000,10,5);
    return result({
      status:"PASS",test:"ACTUAL_ANNUAL_XAUUSD_M1",
      source:SOURCE_PAGE,license:SOURCE_LICENSE,
      archiveBytes:zip.byteLength,sourceCorsOrigin:response.headers.get("access-control-allow-origin"),
      priceType:"OTC CFD broker bid",year,observations:candles.length,
      first:audit.first,last:audit.last,spanDays:audit.spanDays,
      duplicateTimestamps:audit.duplicateTimestamps,
      missingMinuteSlotsHeuristic:audit.missingIntervalsWithinSessions,
      archiveDuplicatesRemoved:dataset.duplicatesRemoved,
      baseline:{
        strategy:"SMA_5_10_CROSS",
        initialCapital:research.initial,endingEquity:research.final,
        returnPct:research.totalReturnPct,
        maxDrawdownPct:research.maxDrawdownPct,
        closedTrades:research.trades.length,
        winRatePct:research.winRatePct,
        feeBps:research.feeBps,slippageBps:research.slippageBps,
        execution:research.execution
      },
      caveat:"Test is descriptive only, not independent out-of-sample validation; simulated costs and OTC feed do not represent live execution."
    });
  }catch(e){
    const code=e instanceof Error?e.message:"ARCHIVE_UNAVAILABLE";
    const allowed=["ARCHIVE_YEAR_EMPTY","YEAR_DATA_INCOMPLETE","M1_ARCHIVE_ENTRY_NOT_FOUND",
      "BAD_ARCHIVE_OHLC","BAD_ARCHIVE_TIMESTAMP","UNRECOGNIZED_ARCHIVE_COLUMNS",
      "ARCHIVE_ENTRY_SIZE_INVALID","M1_CANDLE_LIMIT_EXCEEDED","INVALID_ARCHIVE_SIZE"];
    const error=allowed.includes(code)?code:code.startsWith("ARCHIVE_HTTP_")?code:"ARCHIVE_UNAVAILABLE";
    console.error("ANNUAL_ARCHIVE_CHECK",error);
    return result({status:"ERROR",error},502);
  }
}
