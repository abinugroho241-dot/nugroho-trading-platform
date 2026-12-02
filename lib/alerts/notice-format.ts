export type NoticeEvent={kind:"BUY"|"SELL"|"TP"|"SL";minute:number;entry:number;tp:number;sl:number;exit?:number;side:1|-1;id:string;fresh:boolean};
export const TEST_NOTICE:NoticeEvent={kind:"BUY",minute:29845252,entry:4181.068,tp:4188.568,sl:4176.068,side:1,id:"test-historical-29845252",fresh:false};
export function noticeFormat(e:NoticeEvent,test=false){
 if(!["BUY","SELL","TP","SL"].includes(e.kind)||!Number.isSafeInteger(e.minute)||e.minute<=0||
 ![e.entry,e.tp,e.sl].every(x=>Number.isFinite(x)&&x>0)||
 !((e.side===1&&e.tp>e.entry&&e.sl<e.entry)||(e.side===-1&&e.tp<e.entry&&e.sl>e.entry))||
 (e.kind==="BUY"&&e.side!==1)||(e.kind==="SELL"&&e.side!==-1)||
 ((e.kind==="TP"||e.kind==="SL")&&!(typeof e.exit==="number"&&Number.isFinite(e.exit)&&e.exit>0)))throw Error("INVALID_ESE_NOTICE");
 const time=new Date((e.minute+420)*60000).toISOString().slice(0,16).replace("T"," ")+" WIB";
 const title=(test?"[TEST HISTORIS] ":"[SIMULASI LIVE] ")+"NTP | "+e.kind+" XAUUSD M1";
 const fields=[["Waktu",time],["Entry",e.entry.toFixed(3)],["Take Profit",e.tp.toFixed(3)],["Stop Loss",e.sl.toFixed(3)],["Risk / Reward","1 : 1,5"],["Lot standar (simulasi)","0,01"]];
 if(e.kind==="TP"||e.kind==="SL")fields.push(["Exit simulasi",e.exit!.toFixed(3)]);
 const description=test?"Contoh dari transaksi historis ESE. Bukan sinyal saat ini dan tidak untuk membuka order.":"Sinyal ESE berdasarkan candle Biquote terkonfirmasi, dalam mode riset/simulasi. Bukan fill broker, bukan order otomatis.";
 return {title,time,fields,description,text:["NHC Scalping V1.3 ESE",title,...fields.map(([k,v])=>k+": "+v),description].join("\n")};
}
export function freshNotices(status:string,events:NoticeEvent[],seen:Set<string>,now:number){
 if(status!=="MONITORING_SIMULATION")return [];
 return events.filter(e=>e.fresh&&!seen.has(e.id)&&now-e.minute*60000>=0&&now-e.minute*60000<=120000).filter(e=>{if(seen.has(e.id))return false;try{noticeFormat(e);seen.add(e.id);return true}catch{return false}});
}
