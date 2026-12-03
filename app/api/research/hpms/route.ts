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
type Pending={d:number,i:number,inv:number,broken:number,wick:number,dep:boolean,label:string,bi:number,body:number,ret:number};
type Plan={d:number,entry:number,sl:number,tp:number,risk:number,reward:number,rr:number,netRR:number,score:number};
type Signal={p:Pending,atr:number,targets:number[],scoreBase:number,plan:Plan,signalTime:number};
type Trade={entryTime:number,exitTime:number,side:string,entry:number,sl:number,tp:number,exit:number,rr:number,score:number,lot:number,gross:number,net:number,R:number,reason:string,sweepTime:number,bosTime:number,signalTime:number,structure:string,equity:number};
function plan(d:number,e:number,inv:number,targets:number[],atr:number,base:number,why?:(s:string)=>void):Plan|null{
 const fail=(reason:string):null=>{why?.("detail_"+reason);return null};
 if(d*(e-inv)<=0)return fail("invalid_entry");const ahead=targets.filter(x=>d*(x-e)>0);if(!ahead.length)return fail("no_opposing_target");
 const nearest=d===1?Math.min(...ahead):Math.max(...ahead);const raw=d===1?Math.min(inv-.1*atr,e-50*PIP):Math.max(inv+.1*atr,e+50*PIP);
 const sl=d===1?Math.floor(raw/TICK+1e-8)*TICK:Math.ceil(raw/TICK-1e-8)*TICK;
 const t=nearest-d*.05*atr,tp=d===1?Math.floor(t/TICK+1e-8)*TICK:Math.ceil(t/TICK-1e-8)*TICK;
 const risk=d*(e-sl),reward=d*(tp-e),rr=reward/risk,netRR=(reward-COST)/(risk+COST),score=base+(netRR>=2.5?3:0);
 if(risk<50*PIP-1e-8)return fail("minimum_sl");if(reward<100*PIP-1e-8)return fail("minimum_tp");if(netRR<2-1e-8)return fail("minimum_net_rr");if(score<90)return fail("score_below_90");return {d,entry:e,sl:round(sl),tp:round(tp),risk,reward,rr,netRR,score}
}
type Variant={id:string,htf:number,mtf:number,ltf:number,target:"all"|"significant",opportunity?:"rollingSweep"};
const VARIANTS:Record<string,Variant>={B03:{id:"B03",htf:60,mtf:15,ltf:5,target:"all"},H01:{id:"H01",htf:60,mtf:15,ltf:5,target:"significant"},H02A:{id:"H02A",htf:240,mtf:60,ltf:15,target:"significant"},H02B:{id:"H02B",htf:240,mtf:15,ltf:5,target:"significant"},H03A:{id:"H03A",htf:240,mtf:15,ltf:5,target:"significant",opportunity:"rollingSweep"},H03B:{id:"H03B",htf:60,mtf:15,ltf:1,target:"significant",opportunity:"rollingSweep"}};
function run(raw:Bar[],year:number,compound:boolean,v:Variant){
 const l=frame(agg(raw,v.ltf),2,false),m=frame(agg(raw,v.mtf),3,true),h=frame(agg(raw,v.htf),3,true);
 let mi=-1,hi=-1,ri=0,pend:Pending|null=null,sig:Signal|null=null;
 let pos:{p:Plan,lot:number,entryTime:number,sig:Signal}|null=null,eq=10000,peak=10000,dd=0,dailyStart=10000,day=-1,lossesDay=0,stopped=false;
 const trades:Trade[]=[],equity:{time:number,value:number}[]=[],reasons:Record<string,number>={};let candidates=0,ambiguous=0,openRisk=0,markDD=0,markPeak=10000;
 function reject(k:string){reasons[k]=(reasons[k]??0)+1}
 function close(exit:number,t:number,reason:string){if(!pos)return;const p=pos.p,gross=p.d*(exit-p.entry)*100*pos.lot,net=gross-COST*100*pos.lot;eq+=net;peak=Math.max(peak,eq);dd=Math.max(dd,(peak-eq)/peak);if(net<0)lossesDay++;else lossesDay=0;
 trades.push({entryTime:pos.entryTime,exitTime:t,side:p.d===1?"BUY":"SELL",entry:p.entry,sl:p.sl,tp:p.tp,exit,rr:p.netRR,score:p.score,lot:pos.lot,gross:round(gross),net:round(net),R:net/((p.risk+COST)*100*pos.lot),reason,sweepTime:l.b[pos.sig.p.i].t+v.ltf,bosTime:l.b[pos.sig.p.bi].t+v.ltf,signalTime:pos.sig.signalTime,structure:pos.sig.p.label,equity:round(eq)});equity.push({time:t,value:round(eq)});pos=null;if(dd>=.15)stopped=true}
 for(let i=0;i<l.b.length;i++){const x=l.b[i];while(mi+1<m.b.length&&m.b[mi+1].t+v.mtf<=x.t)mi++;while(hi+1<h.b.length&&h.b[hi+1].t+v.htf<=x.t)hi++;
 const d=hi>=0&&h.adx[hi]>=25&&Math.abs(h.fast[hi]-h.slow[hi])/h.atr[hi]>=.5?h.bias[hi]:0;
 const dayNow=Math.floor(x.t/1440);if(dayNow!==day){day=dayNow;dailyStart=eq;lossesDay=0}
 const ready=i>=101&&mi>=0&&hi>=60;
 if(sig){const s:Signal=sig;sig=null;if(!pos&&!stopped&&d===s.p.d&&eq>dailyStart*.98&&lossesDay<3&&s.p.d*(s.plan.tp-x.o)>0&&x.t===s.signalTime){
 const q=plan(s.p.d,x.o,s.p.inv,s.targets,s.atr,s.scoreBase);if(q){const lot=Math.min(60,Math.floor((compound?eq:10000)*.005/((q.risk+COST)*100)*100+1e-8)/100);if(lot>=.01&&eq-(q.risk+COST)*100*lot>=dailyStart*.98){pos={p:q,lot,entryTime:x.t,sig:s};openRisk=Math.max(openRisk,(q.risk+COST)*100*lot)}else reject("risk_or_min_lot")}else reject("next_open_revalidation")}else reject("next_open_regime_gap_or_risk")}
 while(ri<raw.length&&raw[ri].t<x.t+v.ltf){const z=raw[ri++];if(!pos||z.t<x.t)continue;const p=pos.p;
 const sl=p.d===1?z.l<=p.sl:z.h>=p.sl,tp=p.d===1?z.h>=p.tp:z.l<=p.tp;
 if(sl&&tp)ambiguous++;if(sl){close(p.d===1?Math.min(z.o,p.sl):Math.max(z.o,p.sl),z.t+1,"SL");continue}if(tp){close(p.tp,z.t+1,"TP");continue}
 const mark=eq+(p.d*(z.c-p.entry)-COST)*100*pos.lot;markPeak=Math.max(markPeak,mark);markDD=Math.max(markDD,(markPeak-mark)/markPeak);
 if(markDD>=.15){close(z.c,z.t+1,"DD_STOP");stopped=true}
 }
 markPeak=Math.max(markPeak,eq);markDD=Math.max(markDD,(markPeak-eq)/markPeak);
 if(!ready||pos||stopped){pend=null;continue}if(!d||!Number.isFinite(l.atr[i-1])||x.h<=x.l){pend=null;reject("regime_or_data");continue}
 const a=l.atr[i-1];if(a<=0)continue;const zs=m.zones[mi],targets:number[]=[...zs.filter(z=>v.target==="all"||z.dep),...h.zones[hi]].filter(z=>z.side===-d).map(z=>z.p-d*.25*z.a);
 if(pend){const p:Pending=pend;if(p.d!==d||(d===1?x.l<=p.inv:x.h>=p.inv)){pend=null;reject("invalidated");continue}
 if(p.bi<0){if(i-p.i>10){pend=null;reject("break_timeout")}else if(d*(x.c-p.broken)>.05*a&&d*(x.c-x.o)>=.5*a){p.bi=i;p.body=Math.abs(x.c-x.o)/a}continue}
 if(i-p.bi>15){pend=null;reject("retest_timeout");continue}
 if(x.l<=p.broken+.2*a&&x.h>=p.broken-.2*a&&d*(x.c-p.broken)>0&&d*(x.c-x.o)>0){pend=null;p.ret=d*(x.c-p.broken)/a;
 const ar=l.atr.slice(i-101,i-1).sort((a,b)=>a-b),med=(ar[49]+ar[50])/2;if(!(med>0&&a/med>=.5&&a/med<=2.5)){reject("volatility");continue}
 const base=8+2*Number(Math.abs(h.slope[hi])>=.2)+8+2*Number(h.adx[hi]>=30)+8+2*Number(p.dep)+12+3*Number(p.wick>=.55)+12+3*Number(p.body>=.8)+8+2*Number(p.ret>=.1)+12+5+8+2*Number(d*(m.fast[mi]-m.slow[mi])>0);
 const q=plan(d,x.c,p.inv,targets,a,base,reject);if(q){sig={p,atr:a,targets,scoreBase:base,plan:q,signalTime:x.t+v.ltf};candidates++}else reject("target_rr_or_score")}
 continue;
 }
 const wick=(d===1?Math.min(x.o,x.c)-x.l:x.h-Math.max(x.o,x.c))/(x.h-x.l),ext=d===1?x.l:x.h,broken=d===1?l.hi[i-1]:l.lo[i-1],ib=l.internal[i-1];
 if(wick<.4||!ib||!Number.isFinite(broken)||d*(broken-x.c)<=0){reject("no_sweep_structure");continue}
 const prior=l.b.slice(i-10,i),roll=d===1?Math.min(...prior.map(b=>b.l)):Math.max(...prior.map(b=>b.h)),body=d*(x.c-x.o)/(x.h-x.l);
 const rolling=v.opportunity==="rollingSweep"&&prior.length===10&&d*(roll-ext)>.05*a&&d*(x.c-roll)>0&&body>=.25&&d*(m.fast[mi]-m.slow[mi])>0;
 const eligible=zs.filter(z=>z.side===d&&((d*(z.p-ext)>.05*a&&d*(x.c-z.p)>0)||(rolling&&Math.abs(roll-z.p)<=.25*z.a&&ext>=z.p-.25*z.a-.5*a&&ext<=z.p+.25*z.a+.5*a))&&(d===1?x.l<=z.p+.25*z.a:x.h>=z.p-.25*z.a)).sort((a,b)=>Math.abs(a.p-x.c)-Math.abs(b.p-x.c));
 if(!eligible.length){reject("no_valid_zone_sweep");continue}const z=eligible[0];pend={d,i,inv:ext,broken,wick,dep:z.dep,label:ib===d?"BOS":"CHoCH",bi:-1,body:0,ret:0}
 }
 if(pos){const z=raw.at(-1)!;close(z.c,z.t+1,"END_OF_DATA")}
 const wins=trades.filter(t=>t.net>0),loss=trades.filter(t=>t.net<0);const gp=wins.reduce((s,t)=>s+t.net,0),gl=-loss.reduce((s,t)=>s+t.net,0),sumR=trades.reduce((s,t)=>s+t.R,0);let cw=0,cl=0,mw=0,ml=0;for(const t of trades){cw=t.net>0?cw+1:0;cl=t.net<0?cl+1:0;mw=Math.max(mw,cw);ml=Math.max(ml,cl)}
 const coverage=new Map<string,{bars:number,first:number,last:number}>();for(const b of raw){const key=new Date(b.t*60000).toISOString().slice(0,7);const p=coverage.get(key);if(p){p.bars++;p.last=b.t}else coverage.set(key,{bars:1,first:b.t,last:b.t})}
 const monthly=[];let balance=10000;
 for(let mo=0;mo<12;mo++){const month=year+"-"+String(mo+1).padStart(2,"0"),cv=coverage.get(month);const ts=trades.filter(t=>new Date((t.exitTime-1)*60000).toISOString().slice(0,7)===month);
 const net=ts.reduce((s,t)=>s+t.net,0),wp=ts.filter(t=>t.net>0),lp=ts.filter(t=>t.net<0),w=wp.reduce((s,t)=>s+t.net,0),loss=-lp.reduce((s,t)=>s+t.net,0);
 const start=balance;balance+=net;
 const covered=cv?((new Date(cv.first*60000).getUTCDate()<=4&&new Date(cv.last*60000).getUTCDate()>=new Date(Date.UTC(year,mo+1,0)).getUTCDate()-4)?"SPAN_OK_GAPS_UNAUDITED":"PARTIAL"):"NO_DATA";
 monthly.push({month,coverage:covered,m1:cv?.bars??0,trades:ts.length,wins:wp.length,losses:lp.length,net:cv?round(net):null,returnPct:cv&&start>0?100*net/start:null,profitFactor:loss?w/loss:null,expectancyR:ts.length?ts.reduce((s,t)=>s+t.R,0)/ts.length:null,balance:cv?round(balance):null});}
 const validMonths=monthly.filter(m=>m.coverage==="SPAN_OK_GAPS_UNAUDITED"),positiveMonths=validMonths.filter(m=>(m.net??0)>0).length;
 const n=trades.length;return {year,compound,variant:v,monthly,coveredMonths:validMonths.length,positiveMonths,positiveMonthRatio:validMonths.length?positiveMonths/validMonths.length:null,bars:{m1:raw.length,ltf:l.b.length,mtf:m.b.length,htf:h.b.length},first:new Date(raw[0].t*60000).toISOString(),last:new Date(raw.at(-1)!.t*60000).toISOString(),initial:10000,endingEquity:round(eq),returnPct:round((eq/10000-1)*100),totalTrades:n,winningTrades:wins.length,losingTrades:loss.length,breakeven:n-wins.length-loss.length,winRatePct:n?wins.length/n*100:null,profitFactor:gl?gp/gl:null,grossProfitBeforeCosts:trades.reduce((s,t)=>s+Math.max(t.gross,0),0),grossLossBeforeCosts:-trades.reduce((s,t)=>s+Math.min(t.gross,0),0),grossPnL:trades.reduce((s,t)=>s+t.gross,0),netProfit:round(eq-10000),netWinningSum:gp,netLosingSum:gl,avgWin:wins.length?gp/wins.length:null,avgLoss:loss.length?gl/loss.length:null,expectancyR:n?sumR/n:null,totalR:sumR,averageRR:n?trades.reduce((s,t)=>s+t.rr,0)/n:null,maxDrawdownPct:Math.max(dd,markDD)*100,closedDrawdownPct:dd*100,maximumConsecutiveWins:mw,maximumConsecutiveLosses:ml,recoveryFactor:dd?(eq-10000)/(10000*dd):null,averageTradesMonth:n/12,averageTradesWeek:n/52,averageTradesDay:n/365,candidates,ambiguous,openRisk,stopped,reasons,trades,equity};
}
import { unzipSync,strFromU8 } from "fflate";
import { createHash } from "node:crypto";
const GROUPS:Record<string,string>={"2004-2009":"0446541d9b47dc7045cd5e805b34c1a80742bf61dee3dfee4e5ba880e0c5efec","2010-2014":"c04816fa83e14ebb5a8e0ad80feb9d8a20df18ef0b8f38dd81f654f8754b169a","2015-2019":"860a11ba5e6d08089275e257b8e653df3cb7ffbc6fb24aade3dbbf842017e9cf","2020-2025":"8d5da4d163380ae72065100f4b1f01fb189aee7276aa7f40b1a51d240208b9e0"};
const config={symbol:"XAUUSD",timeframes:"H1/M15/M5",pip:PIP,tick:TICK,costPerOz:COST,spread:.32,roundTripSlippage:.10,commission:0,risk:.005,minimumSLPips:50,minimumTPPips:100,minimumNetRR:2,minimumScore:90,session:"ALL",fill:"next M5 open, M1 exits, SL first on ambiguity",onePosition:true};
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
async function referenceGroup(group:string,compound:boolean,v:Variant){
 const expected=GROUPS[group];if(!expected)throw Error("UNKNOWN_REFERENCE_GROUP");
 const url="https://codeload.github.com/parshant65-lang/Gold-XAUUSD-1m-"+group+"-Historical-Data/zip/refs/heads/main";
 const res=await fetch(url,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!res.ok)throw Error("REFERENCE_HTTP_"+res.status);
 const zip=new Uint8Array(await res.arrayBuffer());if(zip.byteLength>250*1024*1024)throw Error("REFERENCE_ARCHIVE_TOO_LARGE");
 const hash=createHash("sha256").update(zip).digest("hex");if(hash!==expected)throw Error("REFERENCE_SHA256_MISMATCH");
 let extracted=0;const skippedCSV:string[]=[];let allCSV=0;const files=unzipSync(zip,{filter(info){if(/\.csv$/i.test(info.name))allCSV++;const ok=/\/XAUUSD_1m_\d{4}-\d{2}-\d{2}\.csv$/i.test(info.name);if(!ok&&/\.csv$/i.test(info.name))skippedCSV.push(info.name);if(ok){extracted+=info.originalSize;if(extracted>500*1024*1024)throw Error("EXTRACTED_LIMIT")}return ok}});
 const keys=Object.keys(files).sort();if(!keys.length)throw Error("REFERENCE_NO_CSV");
 const [first,last]=group.split("-").map(Number);const results=[];for(let year=first;year<=last;year++){const raw:Bar[]=[];for(const k of keys){if(k.includes("/XAUUSD_1m_"+year+"-"))for(const bar of parseRows(strFromU8(files[k]),year,true))raw.push(bar)}
 if(!raw.length){results.push({year,status:"NO_DATA"});continue}
 const audit=validate(raw);results.push({status:"PASS",audit,...run(raw,year,compound,v)});}
 return {status:"PASS",version:"NHC Hybrid V2.0 research — H01/H02/H03 ablation",source:url,archiveSha256:hash,group,csvAudit:{allCSV,selectedCSV:keys.length,skippedCSV,parsedRows:results.reduce((s,r)=>s+("bars" in r?(r.bars?.m1??0):0),0)},config:{...config,timeframes:[v.htf,v.mtf,v.ltf].join("/"),targetMode:v.target,opportunity:v.opportunity??"pivot",fill:"next LTF open, M1 exits"},limitations:["Reference feed differs from Sepaul; keep results separate","Yearly resets and warm-up; not continuous equity","Costs are fixed proxy; no swap or actual bid/ask","No full-session calendar audit"],results};
}
async function partial2026(compound:boolean,v:Variant){
 const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);
 const zip=new Uint8Array(await r.arrayBuffer()),files=unzipSync(zip,{filter(i){return /(?:^|\/)xauusd_m1\.csv$/i.test(i.name)&&i.originalSize<350*1024*1024}}),key=Object.keys(files)[0];if(!key)throw Error("NO_M1_CSV");
 const raw=parseRows(strFromU8(files[key]),2026,false).filter(b=>b.t<Date.UTC(2026,11,3)/60000);const audit=validate(raw);
 return {status:"PASS",version:"NHC Hybrid V2.0 research — H01/H02/H03 ablation",source:SOURCE_PAGE,config:{...config,timeframes:[v.htf,v.mtf,v.ltf].join("/"),targetMode:v.target,opportunity:v.opportunity??"pivot",fill:"next LTF open, M1 exits"},partial:true,audit,limitations:["Partial 2026 archive; use first/last timestamp, not full-year performance","Fixed cost proxy, annual reset"],...run(raw,2026,compound,v)};
}
function lab(){return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>NTP — HPMS Research Lab</title><style>body{font:16px system-ui;background:#0e1726;color:#e5edf7;max-width:1050px;margin:40px auto;padding:18px}button,select{font:inherit;padding:10px;border:1px solid #405573;border-radius:7px;background:#192c45;color:#e5edf7}button{cursor:pointer;background:#2359a3}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#132137;padding:18px;border-radius:8px}a{color:#95c7ff}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #34445d;padding:8px;text-align:right}td:first-child,th:first-child{text-align:left}small{color:#9aabc3}</style><a href="/">← NTP</a><h1>NHC Hybrid V2.0 — Research Lab (H01/H02/H03)</h1><p>XAUUSD · H1/M15/M5 · A+ · SL 50 pip minimum · TP 100 pip minimum · Net RR ≥2 · Simulasi saja.</p><select id="period"><option value="year=2025">Sepaul 2025</option><option value="year=2021">Sepaul 2021</option><option value="year=2022">Sepaul 2022</option><option value="year=2023">Sepaul 2023</option><option value="year=2024">Sepaul 2024</option><option value="year=2026">Sepaul 2026 (parsial)</option><option value="group=2004-2009">Reference 2004–2009</option><option value="group=2010-2014">Reference 2010–2014</option><option value="group=2015-2019">Reference 2015–2019</option><option value="group=2020-2025">Reference 2020–2025</option></select> <select id="variant"><option value="B03">B03 baseline H1/M15/M5</option><option value="H01">H01 significant targets H1/M15/M5</option><option value="H02A">H02A H4/H1/M15</option><option value="H02B">H02B H4/M15/M5</option><option value="H03A">H03A rolling sweep H4/M15/M5</option><option value="H03B">H03B rolling sweep H1/M15/M1</option></select> <select id="mode"><option value="1">Compounding</option><option value="0">Fixed risk</option></select> <button id="run">Jalankan backtest</button> <button id="download" disabled>Ekspor JSON</button><p id="status">Belum dijalankan.</p><div id="results"></div><details><summary>Trade ledger dan laporan lengkap</summary><pre id="raw"></pre></details><script>let data;const $=id=>document.getElementById(id);$("run").onclick=async()=>{$("run").disabled=true;$("download").disabled=true;$("status").textContent="Mengakses arsip asli dan menghitung...";$("results").replaceChildren();$("raw").textContent="";try{const res=await fetch("?"+$("period").value+"&compound="+$("mode").value+"&variant="+$("variant").value);data=await res.json();if(!res.ok||data.status!=="PASS")throw Error(data.error||"BACKTEST_ERROR");const rr=data.results||[data],table=document.createElement("table");let header=table.insertRow();["Tahun","M1","Trade","WR %","Net USD","Max DD %","Expectancy R"].forEach(v=>{const th=document.createElement("th");th.textContent=v;header.append(th)});const fmt=v=>v==null?"N/A":typeof v==="number"?v.toLocaleString("id-ID",{maximumFractionDigits:3}):String(v);for(const r of rr){const row=table.insertRow();[r.year,r.bars?.m1,r.totalTrades,r.winRatePct,r.netProfit,r.maxDrawdownPct,r.expectancyR].forEach(v=>row.insertCell().textContent=fmt(v))}$("results").append(table);const mt=document.createElement("table");const mh=mt.insertRow();["Bulan","Cakupan","Trade","Net USD","Return %","Balance"].forEach(v=>{const th=document.createElement("th");th.textContent=v;mh.append(th)});for(const r of rr)for(const m of r.monthly||[]){const row=mt.insertRow();[m.month,m.coverage,m.trades,m.net,m.returnPct,m.balance].forEach(v=>row.insertCell().textContent=fmt(v))} $("results").append(mt);$("raw").textContent=JSON.stringify(data,null,2);$("status").textContent="Backtest aktual selesai — "+rr.length+" periode.";$("download").disabled=false}catch(e){$("status").textContent="ERROR: "+e.message}finally{$("run").disabled=false}};$("download").onclick=()=>{const a=document.createElement("a"),u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));a.href=u;a.download="HPMS-backtest.json";a.click();URL.revokeObjectURL(u)};</script></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})}

export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/nhc-hybrid-v2-research")return Response.json({error:"PREVIEW_ONLY"},{status:403});
 const q=new URL(request.url).searchParams,year=Number(q.get("year")??2025),compound=q.get("compound")!=="0",v=VARIANTS[q.get("variant")??"B03"];if(!v)return Response.json({error:"INVALID_VARIANT"},{status:400});if(q.get("view")==="1")return lab();try{const group=q.get("group");if(group)return Response.json(await referenceGroup(group,compound,v));if(year===2026)return Response.json(await partial2026(compound,v))}catch(e){return Response.json({status:"ERROR",error:e instanceof Error?e.message:"UNKNOWN"},{status:502})}if(!Number.isInteger(year)||year<2021||year>2025)return Response.json({error:"ARCHIVE_YEAR_UNSUPPORTED",available:[2021,2022,2023,2024,2025]},{status:400});
 try{const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);const data=parseGoldM1Archive(new Uint8Array(await r.arrayBuffer()),year);const raw=data.series.candles.map(c=>({t:Date.parse(c.date)/60000,o:c.open,h:c.high,l:c.low,c:c.close}));if(raw.length<150000)throw Error("INCOMPLETE_ARCHIVE");
 const result=run(raw,year,compound,v);
 return Response.json({status:"PASS",version:"NHC Hybrid V2.0 research — H01/H02/H03 ablation",source:SOURCE_PAGE,config:{symbol:"XAUUSD",timeframes:[v.htf,v.mtf,v.ltf].join("/"),targetMode:v.target,opportunity:v.opportunity??"pivot",pip:PIP,tick:TICK,costPerOz:COST,spread:.32,roundTripSlippage:.10,commission:0,risk:.005,minimumSLPips:50,minimumTPPips:100,minimumNetRR:2,minimumScore:90,session:"ALL",fill:"next LTF open, M1 exits, SL first on ambiguity",onePosition:true},limitations:["OTC bid proxy, fixed costs, no swaps or margin; no actual historical bid/ask","Each calendar year initialized separately; warmup 60 H1 bars; not continuous 23-year equity","MTF and HTF pivot zones, strictly prior completed timeframe buckets; no complete session-calendar validation","Daily and maximum drawdown controls based on sampled equity; no gap risk guarantee","No live order execution; native port requires parity tests against Python reference"],...result},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({status:"ERROR",error:e instanceof Error?e.message:"UNKNOWN"},{status:502})}
}
