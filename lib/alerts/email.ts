// Server-side email adapter. Never expose credentials to browser bundles.
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export type EmailConfig={apiKey:string;recipient:string;sender:string};
export type SignalNotice={kind:"BUY"|"SELL"|"TP"|"SL";minute:number;entry:number;tp:number;sl:number;lot:number};
export function emailConfig(env:Record<string,string|undefined>=process.env):EmailConfig|null{
 const apiKey=env.RESEND_API_KEY?.trim(),recipient=env.NTP_ALERT_EMAIL?.trim(),sender=env.NTP_ALERT_FROM?.trim()||"NTP Signal Alert <onboarding@resend.dev>";
 return apiKey&&apiKey.startsWith("re_")&&recipient&&EMAIL.test(recipient)?{apiKey,recipient,sender}:null;
}
export function signalMessage(s:SignalNotice){
 if(!["BUY","SELL","TP","SL"].includes(s.kind)||!Number.isSafeInteger(s.minute)||s.minute<=0||![s.entry,s.tp,s.sl,s.lot].every(v=>Number.isFinite(v)&&v>0)||!((s.tp>s.entry&&s.sl<s.entry)||(s.tp<s.entry&&s.sl>s.entry)))throw Error("INVALID_SIGNAL");
 const price=(n:number)=>n.toFixed(3),stamp=new Date((s.minute+420)*60000).toISOString().slice(0,16).replace("T"," ")+" WIB";
 return {subject:"NTP | "+s.kind+" XAUUSD M1 | "+stamp,text:["NTP Signal Alert — NHC Scalping V1.3 ESE",s.kind+" | XAUUSD M1",stamp,"Entry: "+price(s.entry),"TP: "+price(s.tp),"SL: "+price(s.sl),"Lot standar: "+s.lot,"Sinyal riset/simulasi; bukan order otomatis."].join("\n"),key:"ntp-ese-"+s.kind+"-"+s.minute+"-"+price(s.entry)};
}
export async function deliverEmail(config:EmailConfig,message:{subject:string;text:string;key:string},request:typeof fetch=fetch){
 const response=await request("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+config.apiKey,"Content-Type":"application/json","Idempotency-Key":message.key},body:JSON.stringify({from:config.sender,to:[config.recipient],subject:message.subject,text:message.text}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("EMAIL_PROVIDER_HTTP_"+response.status);
 const result=await response.json() as {id?:unknown};
 if(typeof result.id!=="string"||!result.id)throw Error("EMAIL_PROVIDER_RESPONSE_INVALID");
 return {accepted:true,id:result.id};
}
export async function sendSignalEmail(s:SignalNotice){
 const config=emailConfig();if(!config)throw Error("EMAIL_NOT_CONFIGURED");return deliverEmail(config,signalMessage(s));
}
