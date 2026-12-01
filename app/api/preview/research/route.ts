import { getAlphaVantageHistory,parseQuery } from "../../../../lib/market/alpha-vantage";
import { indicator,registry,type IndicatorId } from "../../../../lib/indicators/engine";
import { backtest,evaluateCandidates } from "../../../../lib/strategy/backtest";
import { walkForward } from "../../../../lib/strategy/walk-forward";
import { metrics } from "../../../../lib/strategy/metrics";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const reply=(data:unknown,status:number)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(req:Request){
  if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/market-data-engine")return reply({status:"NOT CONNECTED",error:"PREVIEW_ONLY"},403);
  if(!process.env.NTP_ACCESS_TOKEN||!process.env.ALPHA_VANTAGE_API_KEY)return reply({status:"NOT CONNECTED",error:"MISSING_CONFIGURATION"},503);
  const p=new URL(req.url).searchParams,mode=p.get("mode")??"backtest";let q;
  if(!["indicator","backtest","optimize","walk-forward"].includes(mode))return reply({status:"ERROR",error:"INVALID_MODE"},400);
  try{q=parseQuery(p.get("asset"),p.get("symbol"),"1d")}catch{return reply({status:"ERROR",error:"INVALID_SYMBOL"},400)}
  const fast=Number(p.get("fast")??5),slow=Number(p.get("slow")??10),period=Number(p.get("period")??14),id=p.get("indicator")??"SMA",fee=Number(p.get("feeBps")??10),slip=Number(p.get("slippageBps")??5);
  if(!Number.isInteger(fast)||!Number.isInteger(slow)||fast<2||slow<=fast||slow>200||!Number.isInteger(period)||period<2||period>200||!Number.isFinite(fee)||fee<0||fee>1000||!Number.isFinite(slip)||slip<0||slip>1000||!registry.some(([x])=>x===id))return reply({status:"ERROR",error:"INVALID_PARAMETERS"},400);
  try{
    const series=await getAlphaVantageHistory(q,process.env.ALPHA_VANTAGE_API_KEY),c=series.candles;
    let data:unknown;
    if(mode==="indicator"){const r=indicator(id as IndicatorId,c,period);data={id,period,lines:Object.fromEntries(Object.entries(r.lines).map(([name,values])=>[name,{valid:values.filter(v=>v!==null).length,last:values.at(-1)}])),profitability:"NOT_APPLICABLE_WITHOUT_RULES"}}
    else if(mode==="backtest"){const r=backtest(c,fast,slow,10000,fee,slip);const {trades,equity,...summary}=r;data={...summary,completedTrades:trades.length,metrics:metrics(r,c)}}
    else if(mode==="walk-forward")data=walkForward(c,fee,slip);
    else{const r=evaluateCandidates(c,fee,slip);const concise=(x:typeof r.candidate)=>({fast:x.fast,slow:x.slow,totalReturnPct:x.totalReturnPct,maxDrawdownPct:x.maxDrawdownPct,closedTrades:x.trades.length});data={splitDate:r.splitDate,trainObservations:r.trainObservations,testObservations:r.testObservations,ranking:r.ranking,candidate:concise(r.candidate),baseline:concise(r.baseline),validation:r.validation,approval:r.approval};}
    return reply({status:"CONNECTED",provider:series.provider,symbol:q.symbol,asset:q.asset,interval:"1d",observations:c.length,from:c[0].date,to:c.at(-1)?.date,mode,feeBps:fee,slippageBps:slip,version:"0.3.1",validated:"RESEARCH_ONLY",data},200);
  }catch(e){const msg=e instanceof Error?e.message:"";return reply({status:"ERROR",error:["PROVIDER_LIMIT","PROVIDER_ENTITLEMENT_REQUIRED","PROVIDER_UNAVAILABLE","PROVIDER_REJECTED","INVALID_PROVIDER_RESPONSE","INVALID_CANDLE"].includes(msg)?msg:"RESEARCH_OR_PROVIDER_FAILED"},msg==="PROVIDER_LIMIT"?429:502)}
}
