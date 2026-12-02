import {authorized} from "../../../../lib/market/access";
import {fetchMarket,parseMarketQuery} from "../../../../lib/market/router";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const reply=(body:unknown,status:number)=>Response.json(body,{status,headers:{"Cache-Control":"private,no-store"}});
export async function GET(req:Request){
  if(!process.env.NTP_ACCESS_TOKEN||process.env.NTP_ACCESS_TOKEN.length<32)return reply({status:"NOT CONNECTED",error:"OWNER_ACCESS_NOT_CONFIGURED"},503);
  if(!authorized(req.headers.get("authorization"),process.env.NTP_ACCESS_TOKEN))return reply({status:"ERROR",error:"UNAUTHORIZED"},401);
  const p=new URL(req.url).searchParams;let q;
  try{q=parseMarketQuery(p.get("asset"),p.get("symbol"),p.get("interval"),p.get("exchange"),p.get("provider"))}catch{return reply({status:"ERROR",error:"INVALID_OR_UNSUPPORTED_QUERY"},400)}
  try{return reply({status:"CONNECTED",data:await fetchMarket(q,{alpha:process.env.ALPHA_VANTAGE_API_KEY,twelve:process.env.TWELVE_DATA_API_KEY})},200)}catch(e){const code=e instanceof Error?e.message:"";const missing=code.endsWith("_KEY_MISSING");const safe=["TWELVE_DATA_KEY_MISSING","ALPHA_VANTAGE_KEY_MISSING","PROVIDER_LIMIT","PROVIDER_ENTITLEMENT_REQUIRED","PROVIDER_REJECTED","PROVIDER_KEY_REJECTED","PROVIDER_SYMBOL_MISMATCH","PROVIDER_INTERVAL_MISMATCH","PROVIDER_EXCHANGE_MISMATCH","INVALID_CANDLE","INVALID_PROVIDER_RESPONSE","INVALID_DATE","EMPTY_SERIES","PROVIDER_UNAVAILABLE"];return reply({status:missing?"NOT CONNECTED":"ERROR",provider:q.provider,error:safe.includes(code)?code:"UPSTREAM_FAILURE"},missing?503:code==="PROVIDER_LIMIT"?429:502)}
}
