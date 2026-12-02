import {emailConfig} from "../../../../lib/alerts/email";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/nhc-ese-research")return Response.json({status:"PREVIEW_ONLY"},{status:403});
 const headers={"Cache-Control":"no-store"};
 const url=process.env.NTP_MONITOR_STATUS_URL,token=process.env.NTP_MONITOR_TOKEN;
 const fallback={emailConfigured:!!emailConfig(),monitorActive:false,deliveryVerified:false,reason:"CLOUD_MONITOR_NOT_CONFIGURED"};
 if(!url||!token||token.length<32)return Response.json(fallback,{headers});
 try{
  const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/status")throw Error("INVALID_MONITOR_URL");
  const r=await fetch(u,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(5000),redirect:"error"});
  if(!r.ok)throw Error("MONITOR_UNREACHABLE");const s=await r.json();
  const age=Date.now()-Number(s.heartbeat),fresh=Number.isFinite(age)&&age>=0&&age<90000;
  return Response.json({emailConfigured:s.emailConfigured===true,monitorActive:fresh&&s.monitorActive===true,deliveryVerified:s.deliveryVerified===true,reason:fresh?String(s.reason).slice(0,100):"MONITOR_HEARTBEAT_STALE",provider:String(s.provider).slice(0,40),heartbeat:fresh?s.heartbeat:null,view:s.view??null,candles:Array.isArray(s.candles)?s.candles.slice(-600):[],accepted:Number.isSafeInteger(s.accepted)?s.accepted:0},{headers});
 }catch{return Response.json({...fallback,reason:"CLOUD_MONITOR_UNREACHABLE"},{headers})}
}
