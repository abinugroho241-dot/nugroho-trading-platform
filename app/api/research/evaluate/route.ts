import { authorized } from "../../../../lib/market/access";
import { getAlphaVantageHistory,parseQuery } from "../../../../lib/market/alpha-vantage";
import { indicator,registry,type IndicatorId } from "../../../../lib/indicators/engine";
import { backtest,evaluateCandidates } from "../../../../lib/strategy/backtest";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function reply(body:unknown,status:number){return Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});}
export async function POST(request:Request){
  if(!authorized(request.headers.get("authorization"),process.env.NTP_ACCESS_TOKEN))return reply({status:"ERROR",error:"UNAUTHORIZED"},401);
  if(!process.env.ALPHA_VANTAGE_API_KEY)return reply({status:"NOT CONNECTED",error:"PROVIDER_KEY_MISSING"},503);
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=="object"||!["indicator","backtest","optimize"].includes(body.mode))return reply({status:"ERROR",error:"INVALID_REQUEST"},400);
  let q;try{q=parseQuery(typeof body.asset==="string"?body.asset:null,typeof body.symbol==="string"?body.symbol:null,"1d")}catch{return reply({status:"ERROR",error:"INVALID_SYMBOL"},400)}
  const n=body.period??14,fast=body.fast??5,slow=body.slow??10,fee=body.feeBps??10,slippage=body.slippageBps??5;
  if(!Number.isInteger(n)||n<2||n>200||!Number.isInteger(fast)||!Number.isInteger(slow)||fast<2||slow<=fast||slow>200||typeof fee!=="number"||!Number.isFinite(fee)||fee<0||fee>1000||typeof slippage!=="number"||!Number.isFinite(slippage)||slippage<0||slippage>1000)return reply({status:"ERROR",error:"INVALID_PARAMETERS"},400);
  if(body.mode==="indicator"&&!registry.some(([id])=>id===body.indicator))return reply({status:"ERROR",error:"UNKNOWN_INDICATOR"},400);
  try{
    const series=await getAlphaVantageHistory(q,process.env.ALPHA_VANTAGE_API_KEY);
    const candles=series.candles;
    const data=body.mode==="indicator"?indicator(body.indicator as IndicatorId,candles,n):body.mode==="backtest"?backtest(candles,fast,slow,10000,fee,slippage):evaluateCandidates(candles,fee,slippage);
    return reply({status:"CONNECTED",symbol:q.symbol,asset:q.asset,interval:"1d",provider:series.provider,observations:candles.length,from:candles[0].date,to:candles.at(-1)?.date,version:"0.3.0",approval:"REQUIRED",data},200);
  }catch{return reply({status:"ERROR",error:"RESEARCH_OR_PROVIDER_FAILED"},502)}
}
