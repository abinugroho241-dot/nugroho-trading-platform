import {fetchMarket,parseMarketQuery} from "../../../../lib/market/router";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const response=(body:unknown,status:number)=>Response.json(body,{status,headers:{"Cache-Control":"private,no-store"}});
export async function GET(request:Request){
  const branch=process.env.VERCEL_GIT_COMMIT_REF;
  if(process.env.VERCEL_ENV!=="preview"||!["feature/market-data-engine","feature/nhc-ese-research"].includes(branch??""))return response({status:"NOT CONNECTED",error:"PREVIEW_ONLY"},403);
  // The ESE preview uses the existing Vercel SSO protection. Only public, keyless Biquote is allowed without the owner-configured token.
  const p=new URL(request.url).searchParams;let q;
  try{q=parseMarketQuery(p.get("asset"),p.get("symbol"),p.get("interval"),p.get("exchange"),p.get("provider"))}catch{return response({status:"ERROR",error:"INVALID_SYMBOL_OR_INTERVAL"},400)}
  if(!process.env.NTP_ACCESS_TOKEN&&(branch!=="feature/nhc-ese-research"||q.provider!=="biquote"))return response({status:"NOT CONNECTED",error:"OWNER_ACCESS_NOT_CONFIGURED"},503);
  try{return response({status:"CONNECTED",data:await fetchMarket(q,{alpha:process.env.ALPHA_VANTAGE_API_KEY,twelve:process.env.TWELVE_DATA_API_KEY})},200)}
  catch(e){const code=e instanceof Error?e.message:"";const config=code.endsWith("_KEY_MISSING");const allowed=["PROVIDER_LIMIT","PROVIDER_ENTITLEMENT_REQUIRED","PROVIDER_REJECTED","PROVIDER_KEY_REJECTED","PROVIDER_SYMBOL_MISMATCH","PROVIDER_INTERVAL_MISMATCH","PROVIDER_EXCHANGE_MISMATCH","INVALID_CANDLE","INVALID_PROVIDER_RESPONSE","INVALID_DATE","EMPTY_SERIES","PROVIDER_UNAVAILABLE","TWELVE_DATA_KEY_MISSING","ALPHA_VANTAGE_KEY_MISSING"];
    return response({status:config?"NOT CONNECTED":"ERROR",provider:q.provider,error:allowed.includes(code)?code:"UPSTREAM_FAILURE"},config?503:code==="PROVIDER_LIMIT"?429:502)}
}
