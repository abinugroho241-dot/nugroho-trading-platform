import { parseGoldM1Archive, ARCHIVE_URL, SOURCE_PAGE } from "../../../../lib/market/sepaul-archive";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
type Bar={t:number,o:number,h:number,l:number,c:number};
type Zone={p:number,a:number,k:number,dep:boolean,side:number};
type Frame={b:Bar[],atr:number[],fast:number[],slow:number[],adx:number[],slope:number[],hi:number[],lo:number[],bias:number[],internal:number[],zones:Zone[][]};
const PIP=.1,TICK=.01,COST=.42;
const round=(x:number)=>Math.round(x*1e8)/1e8;
function agg(raw:Bar[],n:number):Bar[]{const out:Bar[]=[]; for(const b of raw){const t=Math.floor(b.t/n)*n; const q=out.at(-1);if(q&&q.t===t){q.h=Math.max(q.h,b.h);q.l=Math.min(q.l,b.l);q.c=b.c}else out.push({t,o:b.o,h:b.h,l:b.l,c:b.c})}return out}
function frame(b:Bar[],pivot:number,zoneMode:boolean):Frame{
 const f:Frame={b,atr:[],fast:[],slow:[],adx:[],slope:[],hi:[],lo:[],bias:[],internal:[],zones:[]};
 let atr=0,plus=0,minus=0,adx=0,e20=0,e50=0,sh=NaN,sl=NaN,prevH=NaN,prevL=NaN,active:Zone[]=[],candidates:Zone[]=[];
 for(let i=0;i<b.length;i++){
 const x=b[i],p=b[i-1]??x;
 const tr=Math.max(x.h-x.l,Math.abs(x.h-p.c),Math.abs(x.l-p.c));
 const up=x.h-p.h,dn=p.l-x.l,dp=up>dn&&up>0?up:0,dm=dn>up&&dn>0?dn:0;
 atr=i<14?(atr*i+tr)/(i+1):(atr*13+tr)/14;plus=i<14?(plus*i+dp)/(i+1):(plus*13+dp)/14;minus=i<14?(minus*i+dm)/(i+1):(minus*13+dm)/14;
 const dx=plus+minus>0?100*Math.abs(plus-minus)/(plus+minus):0;
 adx=i<27?(adx*Math.max(0,i-13)+dx)/Math.max(1,i-12):(adx*13+dx)/14;
 e20=i?e20+(x.c-e20)*2/21:x.c;e50=i?e50+(x.c-e50)*2/51:x.c;
 f.atr.push(atr);f.fast.push(e20);f.slow.push(e50);f.adx.push(adx);const slope=i>=3&&atr>0?(e50-f.slow[i-3])/atr:0;f.slope.push(slope);
 const bias=i<60?0:e20>e50&&x.c>e50&&slope>0?1:e20<e50&&x.c<e50&&slope<0?-1:0;f.bias.push(bias);
 if(i>=pivot*2){const k=i-pivot,q=b[k],w=b.slice(k-pivot,i+1);for(const side of [1,-1]){const ok=w.every((z,j)=>j===pivot||(side===1?q.l<z.l:q.h>z.h));if(!ok)continue;const price=side===1?q.l:q.h;if(side===1){prevL=sl;sl=price}else{prevH=sh;sh=price}if(zoneMode){const a=f.atr[k];const z={p:price,a,k,dep:false,side};active.push(z);candidates.push(z)}}}
 if(zoneMode){for(const z of candidates){if(i-z.k<=5&&i>z.k){const w=b.slice(z.k+1,i+1);if(w.some(q=>z.side===1?q.h-z.p>=1.5*z.a:z.p-q.l>=1.5*z.a))z.dep=true;}}
 candidates=candidates.filter(z=>i-z.k<5&&!z.dep);active=active.filter(z=>i-z.k<=100&&(z.side===1?x.c>=z.p-.25*z.a:x.c<=z.p+.25*z.a));}
 f.hi.push(sh);f.lo.push(sl);f.internal.push(sh>prevH&&sl>prevL?1:sh<prevH&&sl<prevL?-1:0);f.zones.push(zoneMode?active.map(z=>({...z})):[]);
 }return f;
}

type Mode="PULLBACK"|"BREAK_RETEST"|"ZONE_REJECT"|"SWEEP"|"ALL";
type State={balance:number,peak:number,maxDD:number,halt:boolean};
type Setup={d:number,inv:number,targets:number[],atr:number,base:number,kind:string,time:number};
type Plan={d:number,entry:number,sl:number,tp:number,risk:number,rr:number,score:number};
type Trade={entryTime:number,exitTime:number,kind:string,side:string,entry:number,sl:number,tp:number,exit:number,rr:number,score:number,lot:number,gross:number,net:number,R:number,equity:number,reason:string};
const INITIAL=10000;
const defaults=()=>({balance:INITIAL,peak:INITIAL,maxDD:0,halt:false});
function plan(s:Setup,e:number,cost:number):Plan|null{
 const d=s.d;if(d*(e-s.inv)<=0)return null;
 const targets=s.targets.filter(t=>d*(t-e)>0);if(!targets.length)return null;
 const nearest=d===1?Math.min(...targets):Math.max(...targets);
 const raw=d===1?Math.min(s.inv-.1*s.atr,e-5):Math.max(s.inv+.1*s.atr,e+5);
 const sl=d===1?Math.floor(raw/TICK+1e-8)*TICK:Math.ceil(raw/TICK-1e-8)*TICK;
 const dest=nearest-d*.05*s.atr;
 const tp=d===1?Math.floor(dest/TICK+1e-8)*TICK:Math.ceil(dest/TICK-1e-8)*TICK;
 const risk=d*(e-sl),reward=d*(tp-e),rr=(reward-cost)/(risk+cost);
 const score=s.base+(rr>=2.5?3:0);
 if(risk<5-1e-7||reward<10-1e-7||rr<2-1e-7||score<90)return null;
 return {d,entry:e,sl:round(sl),tp:round(tp),risk,rr,score};
}
type Reverse="SWAP"|"RR2"|"ORIGINAL";
function reversePlan(s:Setup,e:number,cost:number,reverse:Reverse):Plan|null{
 const p=plan(s,e,cost);if(!p||reverse==="ORIGINAL")return p;
 const d=-p.d;
 let sl:number,tp:number;
 if(reverse==="SWAP"){sl=p.tp;tp=p.sl;}
 else{
 const dist=p.risk, reward=Math.max(10,d===1?2*(dist+cost)+cost:2*(dist+cost)+cost,Math.abs(p.tp-e));
 sl=d===1?Math.floor((e-dist)/TICK+1e-8)*TICK:Math.ceil((e+dist)/TICK-1e-8)*TICK;
 const actualRisk=d*(e-sl), actualReward=Math.max(reward,2*(actualRisk+cost)+cost);
 tp=d===1?Math.ceil((e+actualReward)/TICK-1e-8)*TICK:Math.floor((e-actualReward)/TICK+1e-8)*TICK;
 }
 const risk=d*(e-sl),reward=d*(tp-e),rr=(reward-cost)/(risk+cost);
 if(!(sl>0&&tp>0&&risk>0&&reward>0)||reverse==="RR2"&&(risk<5-1e-7||reward<10-1e-7||rr<2-1e-7))return null;
 return {d,entry:e,sl:round(sl),tp:round(tp),risk,rr,score:p.score};
}
function run(raw:Bar[],year:number,mode:Mode,state:State,compound:boolean,cost:number,reverse:Reverse){
 const l=frame(agg(raw,5),2,false),m=frame(agg(raw,60),3,true),h=frame(agg(raw,240),3,true),daily=frame(agg(raw,1440),3,true);
 let eq=state.balance,peak=state.peak,dd=state.maxDD,halt=state.halt,annualPeak=eq,annualDD=0;
 const initial=eq,trades:Trade[]=[],reasons:Record<string,number>={},equity:{time:number,value:number}[]=[];
 let mi=-1,hi=-1,di=-1,ri=0,day=-1,dayStart=eq,lossesDay=0,amb=0,signals=0,accepted=0;
 let pending:Setup|null=null,pos:{p:Plan,lot:number,time:number,kind:string}|null=null;
 let br:{d:number,level:number,i:number,inv:number,body:number}|null=null;
 let sweep:{d:number,level:number,i:number,inv:number,broken:number,wick:number,bos:number,body:number}|null=null;
 const reject=(s:string)=>{reasons[s]=(reasons[s]??0)+1};
 function mark(value:number){peak=Math.max(peak,value);annualPeak=Math.max(annualPeak,value);dd=Math.max(dd,(peak-value)/peak);annualDD=Math.max(annualDD,(annualPeak-value)/annualPeak);if(dd>=.15)halt=true}
 function close(px:number,t:number,reason:string){if(!pos)return;const q=pos.p,gross=q.d*(px-q.entry)*100*pos.lot,net=gross-cost*100*pos.lot;eq+=net;mark(eq);if(net<0)lossesDay++;else if(net>0)lossesDay=0;
 trades.push({entryTime:pos.time,exitTime:t,kind:pos.kind,side:q.d===1?"BUY":"SELL",entry:q.entry,sl:q.sl,tp:q.tp,exit:px,rr:q.rr,score:q.score,lot:pos.lot,gross:round(gross),net:round(net),R:net/((q.risk+cost)*100*pos.lot),equity:round(eq),reason});equity.push({time:t,value:round(eq)});pos=null}
 for(let i=0;i<l.b.length;i++){
 const x=l.b[i],prev=l.b[i-1];while(mi+1<m.b.length&&m.b[mi+1].t+60<=x.t)mi++;while(hi+1<h.b.length&&h.b[hi+1].t+240<=x.t)hi++;while(di+1<daily.b.length&&daily.b[di+1].t+1440<=x.t)di++;
 const d=hi>=60&&h.adx[hi]>=25&&h.atr[hi]>0&&Math.abs(h.fast[hi]-h.slow[hi])/h.atr[hi]>=.5?h.bias[hi]:0;
 if(Math.floor(x.t/1440)!==day){day=Math.floor(x.t/1440);dayStart=eq;lossesDay=0}
 if(pending){const s:Setup=pending;pending=null;if(!pos&&!halt&&d===s.d&&x.t===s.time&&eq>dayStart*.98&&lossesDay<3){
 const p=reversePlan(s,x.o,cost,reverse);if(p){const lot=Math.floor(Math.min(60,(compound?eq:INITIAL)*.005/((p.risk+cost)*100))*100+1e-8)/100;if(lot>=.01&&eq-(p.risk+cost)*100*lot>=dayStart*.98){pos={p,lot,time:x.t,kind:s.kind};accepted++}else reject("size_or_daily_limit")}else reject("next_open_invalid")}else reject("next_open_blocked")}
 while(ri<raw.length&&raw[ri].t<x.t+5){const z=raw[ri++];if(!pos)continue;const p=pos.p;
 const sl=p.d===1?z.l<=p.sl:z.h>=p.sl,tp=p.d===1?z.h>=p.tp:z.l<=p.tp;
 if(sl&&tp)amb++;if(sl){close(p.d===1?Math.min(z.o,p.sl):Math.max(z.o,p.sl),z.t+1,"SL");continue}if(tp){close(p.tp,z.t+1,"TP");continue}
 const value=eq+(p.d*(z.c-p.entry)-cost)*100*pos.lot;mark(value);if(halt)close(z.c,z.t+1,"DD_STOP");
 }
 if(halt||pos||i<101||mi<60||hi<60||di<3||!d||!prev||x.h<=x.l){br=null;sweep=null;continue}
 const a=l.atr[i-1];if(!(a>0))continue;
 const med=l.atr.slice(i-101,i-1).sort((a,b)=>a-b),median=(med[49]+med[50])/2;if(!(median>0&&a/median>=.5&&a/median<=2.5)){reject("volatility");continue}
 if(d*(m.fast[mi]-m.slow[mi])<=0){br=null;sweep=null;continue}
 const zones=[...m.zones[mi],...h.zones[hi]],support=zones.filter(z=>z.side===d&&z.dep);
 // H4 and D1 confirmed opposing pivots, plus H1 significant departure zones. No skipping an eligible nearest obstacle.
 const targets=[...m.zones[mi].filter(z=>z.dep),...h.zones[hi],...daily.zones[di]].filter(z=>z.side===-d).map(z=>z.p-d*.25*z.a);
 const body=d*(x.c-x.o)/a,wick=(d===1?Math.min(x.o,x.c)-x.l:x.h-Math.max(x.o,x.c))/(x.h-x.l),ext=d===1?x.l:x.h;
 const isTouch=(z:Zone)=>x.l<=z.p+.25*z.a&&x.h>=z.p-.25*z.a;
 const supportTouch=support.filter(z=>isTouch(z)&&d*(x.c-z.p)>0);
 const prior=l.b.slice(i-10,i),lo=Math.min(...prior.map(b=>b.l)),hh=Math.max(...prior.map(b=>b.h));
 const candidates:Setup[]=[];
 function add(kind:string,inv:number,quality:number){if(mode!=="ALL"&&mode!==kind)return;signals++;
 // 80 mandatory points: confirmed trend/regime/MTF/structure/rejection/volatility. Additional points objective.
 const base=80+3*Number(h.adx[hi]>=30)+3*Number(Math.abs(h.slope[hi])>=.2)+3*Number(body>=.8)+3*Number(quality>=.55)+2*Number(wick>=.4)+3*Number(d*(x.c-l.fast[i])>0);
 candidates.push({d,inv,targets,atr:a,base,kind,time:x.t+5})}
 // Independently defined experimental setups, not the original HPMS mandatory sequence.
 const ema=l.fast[i-1];
 if(supportTouch.length&&body>=.5&&d*(x.c-ema)>0&&(d===1?x.l<=ema:x.h>=ema)&&d*(l.fast[i-1]-l.slow[i-1])>0){add("PULLBACK",d===1?Math.min(ext,lo,...supportTouch.map(z=>z.p-.25*z.a)):Math.max(ext,hh,...supportTouch.map(z=>z.p+.25*z.a)),Math.min(1,body))}
 if(supportTouch.length&&wick>=.4&&body>=.3&&d*(x.c-prev.c)>0){add("ZONE_REJECT",d===1?Math.min(ext,...supportTouch.map(z=>z.p-.25*z.a)):Math.max(ext,...supportTouch.map(z=>z.p+.25*z.a)),wick)}
 if(br){const b:{d:number,level:number,i:number,inv:number,body:number}=br;if(b.d!==d||i-b.i>15||d*(x.c-b.inv)<=0)br=null;else if(i>b.i&&x.l<=b.level+.2*a&&x.h>=b.level-.2*a&&d*(x.c-b.level)>0&&body>=.5){add("BREAK_RETEST",d===1?Math.min(b.inv,ext):Math.max(b.inv,ext),Math.min(1,b.body));br=null}}
 const broken=d===1?l.hi[i-1]:l.lo[i-1];if(Number.isFinite(broken)&&d*(prev.c-broken)<=0&&d*(x.c-broken)>.05*a&&body>=.5){br={d,level:broken,i,inv:d===1?lo:hh,body}}
 if(sweep){const s:{d:number,level:number,i:number,inv:number,broken:number,wick:number,bos:number,body:number}=sweep;if(s.d!==d||d*(ext-s.inv)<=0||i-s.i>25)sweep=null;else if(s.bos<0){if(i-s.i>10)sweep=null;else if(d*(x.c-s.broken)>.05*a&&body>=.5){s.bos=i;s.body=body}}else if(i-s.bos>15)sweep=null;else if(i>s.bos&&x.l<=s.broken+.2*a&&x.h>=s.broken-.2*a&&d*(x.c-s.broken)>0&&body>=.3){add("SWEEP",s.inv,s.wick);sweep=null}}
 if(!sweep&&wick>=.4&&Number.isFinite(broken)&&d*(broken-x.c)>0){const eligible=zones.find(z=>z.side===d&&d*(z.p-ext)>.05*a&&d*(x.c-z.p)>0);if(eligible)sweep={d,level:eligible.p,i,inv:ext,broken,wick,bos:-1,body:0}}
 const ranked=candidates.map(s=>({s,p:plan(s,x.c,cost)})).filter(k=>k.p!==null).sort((a,b)=>b.p!.score-a.p!.score||a.s.kind.localeCompare(b.s.kind));
 if(ranked.length){pending=ranked[0].s;br=null;sweep=null}else if(candidates.length)reject("rr_target_score");
 }
 if(pos)close(raw.at(-1)!.c,raw.at(-1)!.t+1,"YEAR_END");
 const months=Array.from({length:12},(_,i)=>({month:year+"-"+String(i+1).padStart(2,"0"),m1:0,first:Infinity,last:-Infinity}));
 for(const b of raw){const z=months[new Date(b.t*60000).getUTCMonth()];z.m1++;z.first=Math.min(z.first,b.t);z.last=Math.max(z.last,b.t)}
 let bal=initial;const monthly=months.map((m,i)=>{const ts=trades.filter(t=>new Date((t.exitTime-1)*60000).toISOString().slice(0,7)===m.month),net=ts.reduce((s,t)=>s+t.net,0),start=bal;bal+=net;return {month:m.month,m1:m.m1,coverage:!m.m1?"NO_DATA":new Date(m.first*60000).getUTCDate()<=4&&new Date(m.last*60000).getUTCDate()>=new Date(Date.UTC(year,i+1,0)).getUTCDate()-4?"SPAN_OK_GAPS_UNAUDITED":"PARTIAL",trades:ts.length,wins:ts.filter(t=>t.net>0).length,net:m.m1?round(net):null,returnPct:m.m1?100*net/start:null,balance:m.m1?round(bal):null}})
 const wins=trades.filter(t=>t.net>0),losses=trades.filter(t=>t.net<0),gp=wins.reduce((s,t)=>s+t.net,0),gl=-losses.reduce((s,t)=>s+t.net,0),R=trades.reduce((s,t)=>s+t.R,0);
 return {year,mode,reverse,initial,ending:round(eq),net:round(eq-initial),bars:{m1:raw.length},first:new Date(raw[0].t*60000).toISOString(),last:new Date(raw.at(-1)!.t*60000).toISOString(),n:trades.length,w:wins.length,losses:losses.length,gp,gl,R,pf:gl?gp/gl:null,wr:trades.length?100*wins.length/trades.length:null,annualDD:annualDD*100,signals,accepted,amb,reasons,monthly,trades,equity,state:{balance:round(eq),peak:round(peak),maxDD:dd,halt}};
}
const modes:Mode[]=["PULLBACK","BREAK_RETEST","ZONE_REJECT","SWEEP","ALL"];
import { unzipSync,strFromU8 } from "fflate";
import { createHash } from "node:crypto";
const GROUPS:Record<string,string>={"2004-2009":"0446541d9b47dc7045cd5e805b34c1a80742bf61dee3dfee4e5ba880e0c5efec","2010-2014":"c04816fa83e14ebb5a8e0ad80feb9d8a20df18ef0b8f38dd81f654f8754b169a","2015-2019":"860a11ba5e6d08089275e257b8e653df3cb7ffbc6fb24aade3dbbf842017e9cf","2020-2025":"8d5da4d163380ae72065100f4b1f01fb189aee7276aa7f40b1a51d240208b9e0"};
function parseRows(csv:string,year:number,reference:boolean):Bar[]{
 const rows=csv.replace(/^\uFEFF/,"").split(/\r?\n/),cols=rows.shift()!.split(",").map(s=>s.trim().replaceAll('"',"").toLowerCase()),idx=(s:string)=>cols.indexOf(s);
 const ti=idx(reference?"timestamp":"time"),oi=idx("open"),hi=idx("high"),li=idx("low"),ci=idx("close"),di=idx("datetime_utc");
 if([ti,oi,hi,li,ci].some(i=>i<0)||reference&&di<0)throw Error("UNEXPECTED_CSV_SCHEMA");
 const out:Bar[]=[];for(const row of rows){if(!row.trim())continue;const p=row.split(","),ts=p[ti]?.trim().replaceAll('"',"");
 if(!reference&&!ts.startsWith(String(year)+"-"))continue;
 const ms=reference?Number(ts):Date.parse(ts.replace(" ","T")+"Z");if(!Number.isFinite(ms)||ms%60000!==0||new Date(ms).getUTCFullYear()!==year)throw Error("INVALID_TIMESTAMP");
 if(reference){const t=p[di].trim().replaceAll('"',"").replace(" ","T");if(Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(t)?t:t+"Z")!==ms)throw Error("TIMESTAMP_MISMATCH")}
 const o=Number(p[oi]),h=Number(p[hi]),l=Number(p[li]),c=Number(p[ci]);if(![o,h,l,c].every(Number.isFinite)||!(0<l&&l<=Math.min(o,c)&&Math.max(o,c)<=h))throw Error("INVALID_OHLC");out.push({t:ms/60000,o,h,l,c})}
 return out;
}
function validate(raw:Bar[]){if(!raw.length)throw Error("NO_DATA");let gaps=0;for(let i=1;i<raw.length;i++){if(raw[i].t<=raw[i-1].t)throw Error("DUPLICATE_OR_UNSORTED_TIMESTAMP");if(raw[i].t-raw[i-1].t>5)gaps++}return {duplicates:0,gapsOver5Min:gaps}}
async function referenceGroup(group:string,compound:boolean,mode:Mode,state:State,cost:number,reverse:Reverse){
 const expected=GROUPS[group];if(!expected)throw Error("UNKNOWN_REFERENCE_GROUP");
 const url="https://codeload.github.com/parshant65-lang/Gold-XAUUSD-1m-"+group+"-Historical-Data/zip/refs/heads/main";
 const res=await fetch(url,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!res.ok)throw Error("REFERENCE_HTTP_"+res.status);
 const zip=new Uint8Array(await res.arrayBuffer());if(zip.byteLength>250*1024*1024)throw Error("REFERENCE_ARCHIVE_TOO_LARGE");
 const hash=createHash("sha256").update(zip).digest("hex");if(hash!==expected)throw Error("REFERENCE_SHA256_MISMATCH");
 let extracted=0;const skippedCSV:string[]=[];let allCSV=0;const files=unzipSync(zip,{filter(info){if(/\.csv$/i.test(info.name))allCSV++;const ok=/\/XAUUSD_1m_\d{4}-\d{2}-\d{2}\.csv$/i.test(info.name);if(!ok&&/\.csv$/i.test(info.name))skippedCSV.push(info.name);if(ok){extracted+=info.originalSize;if(extracted>500*1024*1024)throw Error("EXTRACTED_LIMIT")}return ok}});
 const keys=Object.keys(files).sort();if(!keys.length)throw Error("REFERENCE_NO_CSV");
 const [first,last]=group.split("-").map(Number);const results=[];for(let year=first;year<=last;year++){const raw:Bar[]=[];for(const k of keys){if(k.includes("/XAUUSD_1m_"+year+"-"))for(const bar of parseRows(strFromU8(files[k]),year,true))raw.push(bar)}
 if(!raw.length){results.push({year,status:"NO_DATA"});continue}
 const audit=validate(raw);const r=run(raw,year,mode,state,compound,cost,reverse);state=r.state;results.push({status:"PASS",audit,...r});}
 return {status:"PASS",version:"NHC Reverse V2.1 research",source:url,archiveSha256:hash,group,mode,compound,cost,state,results};
}
async function partial2026(compound:boolean,mode:Mode,state:State,cost:number,reverse:Reverse){
 const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);
 const zip=new Uint8Array(await r.arrayBuffer()),files=unzipSync(zip,{filter(i){return /(?:^|\/)xauusd_m1\.csv$/i.test(i.name)&&i.originalSize<350*1024*1024}}),key=Object.keys(files)[0];if(!key)throw Error("NO_M1_CSV");
 const raw=parseRows(strFromU8(files[key]),2026,false).filter(b=>b.t<Date.UTC(2026,11,3)/60000);const audit=validate(raw);
 return {status:"PASS",version:"NHC Reverse V2.1 research",source:SOURCE_PAGE,partial:true,audit,...run(raw,2026,mode,state,compound,cost,reverse)};
}

export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/nhc-reverse-v21-research")return Response.json({error:"PREVIEW_ONLY"},{status:403});
 const q=new URL(request.url).searchParams,mode=(q.get("mode")??"ALL") as Mode,compound=q.get("compound")!=="0",cost=Number(q.get("cost")??.42),reverse=(q.get("reverse")??"RR2") as Reverse;
 if(!["SWAP","RR2","ORIGINAL"].includes(reverse)||!modes.includes(mode)||![.42,.63,.84].includes(cost))return Response.json({error:"INVALID_CONFIG"},{status:400});
 const state:State={balance:Number(q.get("balance")??INITIAL),peak:Number(q.get("peak")??INITIAL),maxDD:Number(q.get("dd")??0),halt:q.get("halt")==="1"};
 if(![state.balance,state.peak,state.maxDD].every(Number.isFinite)||state.balance<=0||state.peak<state.balance||state.maxDD<0||state.maxDD>1||state.maxDD>=.15&&!state.halt)return Response.json({error:"INVALID_CHECKPOINT"},{status:400});
 const limitations=["SWAP reverses direction and exchanges original SL/TP: violates minimum reward/risk and TP, diagnostic only. RR2 reverses direction and projects geometric target with original risk distance: not structural target; original score is signal quality only, not reverse confidence. No live orders.","Independent opportunity methods differ from original HPMS sequence; scores are rules, not probabilities","Annual signal warmup resets and year-end liquidation; balance and drawdown carried via checkpoints; not uninterrupted position simulation","H4/H1/M5, D1 target structure; fixed costs proxy, no swap/margin, incomplete session calendar","XAUUSD only; reference 2004–2025, Sepaul 2026 partial"];
 try{const group=q.get("group");if(group)return Response.json({...await referenceGroup(group,compound,mode,state,cost,reverse),limitations});if(q.get("year")==="2026")return Response.json({...await partial2026(compound,mode,state,cost,reverse),limitations});
 const year=Number(q.get("year")??2025);if(!Number.isInteger(year)||year<2021||year>2025)return Response.json({error:"INVALID_YEAR"},{status:400});
 const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);const data=parseGoldM1Archive(new Uint8Array(await r.arrayBuffer()),year);const raw=data.series.candles.map(c=>({t:Date.parse(c.date)/60000,o:c.open,h:c.high,l:c.low,c:c.close}));validate(raw);
 return Response.json({status:"PASS",version:"NHC Reverse V2.1 research",source:SOURCE_PAGE,limitations,...run(raw,year,mode,state,compound,cost,reverse)});
 }catch(e){return Response.json({status:"ERROR",error:e instanceof Error?e.message:"UNKNOWN"},{status:502})}
}
