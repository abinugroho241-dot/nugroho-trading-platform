// Run on an owner-controlled always-on host. No trading/order API.
import {readFile,writeFile,rename,mkdir,open,unlink} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import {createServer} from "node:http";
import {timingSafeEqual} from "node:crypto";
import {cloudStep,deliverPending} from "../lib/alerts/cloud-core.mjs";
import {oandaFeed,biquoteFeed} from "../lib/market/cloud-feed.mjs";
const provider=process.env.NTP_FEED_PROVIDER??"hfm-mt5",feed=process.env.NTP_FEED_FILE;
const native=["biquote","oanda-practice-mid"].includes(provider)&&!feed;
const path=resolve(process.env.NTP_MONITOR_STATE??"./private/ntp53-state.json");
const token=process.env.NTP_MONITOR_TOKEN,apiKey=process.env.RESEND_API_KEY,recipient=process.env.NTP_ALERT_EMAIL,sender=process.env.NTP_ALERT_FROM??"NTP Signal Alert <onboarding@resend.dev>";
if((!feed&&!native)||!token||token.length<32||!["hfm-mt5","dukascopy-bid","biquote","oanda-practice-mid"].includes(provider))throw Error("CONFIGURE_FEED_AND_MONITOR_TOKEN");
await mkdir(dirname(path),{recursive:true,mode:0o700});
const lock=await open(path+".lock","wx",0o600); // exclusive process; inspect stale lock before restart
let state=null,heartbeat=null,error=null,stopping=false;
try{state=JSON.parse(await readFile(path,"utf8"));if(state.provider!==provider)throw Error("STATE_PROVIDER_MISMATCH")}catch(e){if(e.code!=="ENOENT"){await lock.close();await unlink(path+".lock");throw e}}
async function persist(s){await writeFile(path+".tmp",JSON.stringify(s),{mode:0o600});await rename(path+".tmp",path)}
const configured=Boolean(apiKey?.startsWith("re_")&&recipient&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient));
async function send(m){
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","Idempotency-Key":m.key},body:JSON.stringify({from:sender,to:[recipient],subject:m.subject,text:m.text}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("EMAIL_HTTP_"+r.status);
 return r.json();
}
function snapshot(){const now=Date.now(),alive=heartbeat!==null&&now-heartbeat<90000&&!error;return {provider,monitorActive:alive&&state?.view?.status==="MONITORING_SIMULATION",heartbeat,reason:error??state?.view?.status??"STARTING",emailConfigured:configured,deliveryVerified:!!state?.outbox.some(e=>e.delivery==="ACCEPTED"),view:state?.view?{...state.view,newEvents:[]}:null,accepted:state?.outbox.filter(e=>e.delivery==="ACCEPTED").length??0,candles:(state?.engine.rows??[]).slice(-600).map(([m,open,high,low,close])=>({date:new Date(m*60000).toISOString(),open,high,low,close,volume:null}))}}
const server=createServer((req,res)=>{
 const auth=Buffer.from(req.headers.authorization??""),expected=Buffer.from("Bearer "+token);
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json");
 if(auth.length!==expected.length||!timingSafeEqual(auth,expected)){res.writeHead(401).end('{"error":"UNAUTHORIZED"}');return}
 if(req.method!=="GET"||req.url!=="/status"){res.writeHead(404).end('{}');return}
 res.end(JSON.stringify(snapshot()));
});
server.listen(Number(process.env.NTP_MONITOR_PORT??8787),"127.0.0.1"); // TLS reverse proxy required for remote access
async function tick(){
 try{
  const bootstrap=(state?.engine.rows.length??0)<9000;
  const series=native?(provider==="biquote"?await biquoteFeed():await oandaFeed({account:process.env.OANDA_PRACTICE_ACCOUNT,token:process.env.OANDA_PRACTICE_TOKEN,bootstrap})):JSON.parse(await readFile(feed,"utf8"));
  const now=Date.now();
  if(!Number.isFinite(series.generatedAt)||Math.abs(now-series.generatedAt)>90000)throw Error("FEED_FILE_STALE");
  const next=cloudStep(state,series,now,provider);await persist(next);state=next;
  heartbeat=now;error=null;
  if(configured)state=await deliverPending(state,Date.now(),send,persist);
 }catch(e){error=String(e.message??e).slice(0,160);console.error("NTP53",error)}
}
async function shutdown(){if(stopping)return;stopping=true;server.close();await lock.close();await unlink(path+".lock");}
process.on("SIGINT",()=>{void shutdown().then(()=>process.exit(0))});process.on("SIGTERM",()=>{void shutdown().then(()=>process.exit(0))});
while(!stopping){await tick();await new Promise(r=>setTimeout(r,20000))}
