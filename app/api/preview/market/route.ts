import { getAlphaVantageHistory, parseQuery } from "../../../../lib/market/alpha-vantage";
export const dynamic="force-dynamic";
export const runtime="nodejs";
function response(body:unknown,status:number){return Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});}
// This route is exclusively for the Vercel-authenticated development preview.
// Production must use an app-level identity before exposing data.
export async function GET(request:Request){
  if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/market-data-engine")return response({status:"NOT CONNECTED",error:"PREVIEW_ONLY"},403);
  if(!process.env.NTP_ACCESS_TOKEN||!process.env.ALPHA_VANTAGE_API_KEY)return response({status:"NOT CONNECTED",error:"MISSING_CONFIGURATION"},503);
  const p=new URL(request.url).searchParams;let q;
  try{q=parseQuery(p.get("asset"),p.get("symbol"),p.get("interval"))}catch{return response({status:"ERROR",error:"INVALID_SYMBOL_OR_INTERVAL"},400)}
  try{return response({status:"CONNECTED",data:await getAlphaVantageHistory(q,process.env.ALPHA_VANTAGE_API_KEY)},200)}
  catch(e){const msg=e instanceof Error?e.message:"";return response({status:"ERROR",error:["PROVIDER_LIMIT","PROVIDER_ENTITLEMENT_REQUIRED","PROVIDER_REJECTED","PROVIDER_KEY_REJECTED","INVALID_CANDLE","INVALID_PROVIDER_RESPONSE"].includes(msg)?msg:"UPSTREAM_FAILURE"},msg==="PROVIDER_LIMIT"?429:502)}
}
