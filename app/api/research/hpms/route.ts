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
function plan(d:number,e:number,inv:number,targets:number[],atr:number,base:number):Plan|null{
 if(d*(e-inv)<=0)return null;const ahead=targets.filter(x=>d*(x-e)>0);if(!ahead.length)return null;
 const nearest=d===1?Math.min(...ahead):Math.max(...ahead);const raw=d===1?Math.min(inv-.1*atr,e-50*PIP):Math.max(inv+.1*atr,e+50*PIP);
 const sl=d===1?Math.floor(raw/TICK+1e-8)*TICK:Math.ceil(raw/TICK-1e-8)*TICK;
 const t=nearest-d*.05*atr,tp=d===1?Math.floor(t/TICK+1e-8)*TICK:Math.ceil(t/TICK-1e-8)*TICK;
 const risk=d*(e-sl),reward=d*(tp-e),rr=reward/risk,netRR=(reward-COST)/(risk+COST),score=base+(netRR>=2.5?3:0);
 if(risk<50*PIP-1e-8||reward<100*PIP-1e-8||netRR<2-1e-8||score<90)return null;return {d,entry:e,sl:round(sl),tp:round(tp),risk,reward,rr,netRR,score}
}
function run(raw:Bar[],year:number,compound:boolean){
 const l=frame(agg(raw,5),2,false),m=frame(agg(raw,15),3,true),h=frame(agg(raw,60),3,true);
 let mi=-1,hi=-1,ri=0,pend:Pending|null=null,sig:Signal|null=null;
 let pos:{p:Plan,lot:number,entryTime:number,sig:Signal}|null=null,eq=10000,peak=10000,dd=0,dailyStart=10000,day=-1,lossesDay=0,stopped=false;
 const trades:Trade[]=[],equity:{time:number,value:number}[]=[],reasons:Record<string,number>={};let candidates=0,ambiguous=0,openRisk=0,markDD=0,markPeak=10000;
 function reject(k:string){reasons[k]=(reasons[k]??0)+1}
 function close(exit:number,t:number,reason:string){if(!pos)return;const p=pos.p,gross=p.d*(exit-p.entry)*100*pos.lot,net=gross-COST*100*pos.lot;eq+=net;peak=Math.max(peak,eq);dd=Math.max(dd,(peak-eq)/peak);if(net<0)lossesDay++;else lossesDay=0;
 trades.push({entryTime:pos.entryTime,exitTime:t,side:p.d===1?"BUY":"SELL",entry:p.entry,sl:p.sl,tp:p.tp,exit,rr:p.netRR,score:p.score,lot:pos.lot,gross:round(gross),net:round(net),R:net/((p.risk+COST)*100*pos.lot),reason,sweepTime:l.b[pos.sig.p.i].t+5,bosTime:l.b[pos.sig.p.bi].t+5,signalTime:pos.sig.signalTime,structure:pos.sig.p.label,equity:round(eq)});equity.push({time:t,value:round(eq)});pos=null;if(dd>=.15)stopped=true}
 for(let i=0;i<l.b.length;i++){const x=l.b[i];while(mi+1<m.b.length&&m.b[mi+1].t+15<=x.t)mi++;while(hi+1<h.b.length&&h.b[hi+1].t+60<=x.t)hi++;
 const d=hi>=0&&h.adx[hi]>=25&&Math.abs(h.fast[hi]-h.slow[hi])/h.atr[hi]>=.5?h.bias[hi]:0;
 const dayNow=Math.floor(x.t/1440);if(dayNow!==day){day=dayNow;dailyStart=eq;lossesDay=0}
 const ready=i>=101&&mi>=0&&hi>=60;
 if(sig){const s:Signal=sig;sig=null;if(!pos&&!stopped&&d===s.p.d&&eq>dailyStart*.98&&lossesDay<3&&s.p.d*(s.plan.tp-x.o)>0&&x.t===s.signalTime){
 const q=plan(s.p.d,x.o,s.p.inv,s.targets,s.atr,s.scoreBase);if(q){const lot=Math.min(60,Math.floor((compound?eq:10000)*.005/((q.risk+COST)*100)*100+1e-8)/100);if(lot>=.01&&eq-(q.risk+COST)*100*lot>=dailyStart*.98){pos={p:q,lot,entryTime:x.t,sig:s};openRisk=Math.max(openRisk,(q.risk+COST)*100*lot)}else reject("risk_or_min_lot")}else reject("next_open_revalidation")}else reject("next_open_regime_gap_or_risk")}
 while(ri<raw.length&&raw[ri].t<x.t+5){const z=raw[ri++];if(!pos||z.t<x.t)continue;const p=pos.p;
 const sl=p.d===1?z.l<=p.sl:z.h>=p.sl,tp=p.d===1?z.h>=p.tp:z.l<=p.tp;
 if(sl&&tp)ambiguous++;if(sl){close(p.d===1?Math.min(z.o,p.sl):Math.max(z.o,p.sl),z.t+1,"SL");continue}if(tp){close(p.tp,z.t+1,"TP");continue}
 const mark=eq+(p.d*(z.c-p.entry)-COST)*100*pos.lot;markPeak=Math.max(markPeak,mark);markDD=Math.max(markDD,(markPeak-mark)/markPeak);
 if(markDD>=.15){close(z.c,z.t+1,"DD_STOP");stopped=true}
 }
 markPeak=Math.max(markPeak,eq);markDD=Math.max(markDD,(markPeak-eq)/markPeak);
 if(!ready||pos||stopped){pend=null;continue}if(!d||!Number.isFinite(l.atr[i-1])||x.h<=x.l){pend=null;reject("regime_or_data");continue}
 const a=l.atr[i-1];if(a<=0)continue;const zs=m.zones[mi],targets:number[]=[...zs,...h.zones[hi]].filter(z=>z.side===-d).map(z=>z.p-d*.25*z.a);
 if(pend){const p:Pending=pend;if(p.d!==d||(d===1?x.l<=p.inv:x.h>=p.inv)){pend=null;reject("invalidated");continue}
 if(p.bi<0){if(i-p.i>10){pend=null;reject("break_timeout")}else if(d*(x.c-p.broken)>.05*a&&d*(x.c-x.o)>=.5*a){p.bi=i;p.body=Math.abs(x.c-x.o)/a}continue}
 if(i-p.bi>15){pend=null;reject("retest_timeout");continue}
 if(x.l<=p.broken+.2*a&&x.h>=p.broken-.2*a&&d*(x.c-p.broken)>0&&d*(x.c-x.o)>0){pend=null;p.ret=d*(x.c-p.broken)/a;
 const ar=l.atr.slice(i-101,i-1).sort((a,b)=>a-b),med=(ar[49]+ar[50])/2;if(!(med>0&&a/med>=.5&&a/med<=2.5)){reject("volatility");continue}
 const base=8+2*Number(Math.abs(h.slope[hi])>=.2)+8+2*Number(h.adx[hi]>=30)+8+2*Number(p.dep)+12+3*Number(p.wick>=.55)+12+3*Number(p.body>=.8)+8+2*Number(p.ret>=.1)+12+5+8+2*Number(d*(m.fast[mi]-m.slow[mi])>0);
 const q=plan(d,x.c,p.inv,targets,a,base);if(q){sig={p,atr:a,targets,scoreBase:base,plan:q,signalTime:x.t+5};candidates++}else reject("target_rr_or_score")}
 continue;
 }
 const wick=(d===1?Math.min(x.o,x.c)-x.l:x.h-Math.max(x.o,x.c))/(x.h-x.l),ext=d===1?x.l:x.h,broken=d===1?l.hi[i-1]:l.lo[i-1],ib=l.internal[i-1];
 if(wick<.4||!ib||!Number.isFinite(broken)||d*(broken-x.c)<=0){reject("no_sweep_structure");continue}
 const eligible=zs.filter(z=>z.side===d&&d*(z.p-ext)>.05*a&&d*(x.c-z.p)>0&& (d===1?x.l<=z.p+.25*z.a:x.h>=z.p-.25*z.a)).sort((a,b)=>Math.abs(a.p-x.c)-Math.abs(b.p-x.c));
 if(!eligible.length){reject("no_valid_zone_sweep");continue}const z=eligible[0];pend={d,i,inv:ext,broken,wick,dep:z.dep,label:ib===d?"BOS":"CHoCH",bi:-1,body:0,ret:0}
 }
 if(pos){const z=raw.at(-1)!;close(z.c,z.t+1,"END_OF_DATA")}
 const wins=trades.filter(t=>t.net>0),loss=trades.filter(t=>t.net<0);const gp=wins.reduce((s,t)=>s+t.net,0),gl=-loss.reduce((s,t)=>s+t.net,0),sumR=trades.reduce((s,t)=>s+t.R,0);let cw=0,cl=0,mw=0,ml=0;for(const t of trades){cw=t.net>0?cw+1:0;cl=t.net<0?cl+1:0;mw=Math.max(mw,cw);ml=Math.max(ml,cl)}
 const n=trades.length;return {year,compound,bars:{m1:raw.length,m5:l.b.length,m15:m.b.length,h1:h.b.length},first:new Date(raw[0].t*60000).toISOString(),last:new Date(raw.at(-1)!.t*60000).toISOString(),initial:10000,endingEquity:round(eq),returnPct:round((eq/10000-1)*100),totalTrades:n,winningTrades:wins.length,losingTrades:loss.length,breakeven:n-wins.length-loss.length,winRatePct:n?wins.length/n*100:null,profitFactor:gl?gp/gl:null,grossProfitBeforeCosts:trades.reduce((s,t)=>s+Math.max(t.gross,0),0),grossLossBeforeCosts:-trades.reduce((s,t)=>s+Math.min(t.gross,0),0),grossPnL:trades.reduce((s,t)=>s+t.gross,0),netProfit:round(eq-10000),netWinningSum:gp,netLosingSum:gl,avgWin:wins.length?gp/wins.length:null,avgLoss:loss.length?gl/loss.length:null,expectancyR:n?sumR/n:null,totalR:sumR,averageRR:n?trades.reduce((s,t)=>s+t.rr,0)/n:null,maxDrawdownPct:Math.max(dd,markDD)*100,closedDrawdownPct:dd*100,maximumConsecutiveWins:mw,maximumConsecutiveLosses:ml,recoveryFactor:dd?(eq-10000)/(10000*dd):null,averageTradesMonth:n/12,averageTradesWeek:n/52,averageTradesDay:n/365,candidates,ambiguous,openRisk,stopped,reasons,trades,equity};
}
export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/hpms-v1-research")return Response.json({error:"PREVIEW_ONLY"},{status:403});
 const q=new URL(request.url).searchParams,year=Number(q.get("year")??2025),compound=q.get("compound")!=="0";if(!Number.isInteger(year)||year<2021||year>2025)return Response.json({error:"ARCHIVE_YEAR_UNSUPPORTED",available:[2021,2022,2023,2024,2025]},{status:400});
 try{const r=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!r.ok)throw Error("ARCHIVE_HTTP_"+r.status);const data=parseGoldM1Archive(new Uint8Array(await r.arrayBuffer()),year);const raw=data.series.candles.map(c=>({t:Date.parse(c.date)/60000,o:c.open,h:c.high,l:c.low,c:c.close}));if(raw.length<150000)throw Error("INCOMPLETE_ARCHIVE");
 const result=run(raw,year,compound);
 return Response.json({status:"PASS",version:"HPMS V1.0-native-dev",source:SOURCE_PAGE,config:{symbol:"XAUUSD",timeframes:"H1/M15/M5",pip:PIP,tick:TICK,costPerOz:COST,spread:.32,roundTripSlippage:.10,commission:0,risk:.005,minimumSLPips:50,minimumTPPips:100,minimumNetRR:2,minimumScore:90,session:"ALL",fill:"next M5 open, M1 exits, SL first on ambiguity",onePosition:true},limitations:["OTC bid proxy, fixed costs, no swaps or margin; no actual historical bid/ask","Each calendar year initialized separately; warmup 60 H1 bars; not continuous 23-year equity","MTF and HTF pivot zones, strictly prior completed timeframe buckets; no complete session-calendar validation","Daily and maximum drawdown controls based on sampled equity; no gap risk guarantee","No live order execution; native port requires parity tests against Python reference"],...result},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({status:"ERROR",error:e instanceof Error?e.message:"UNKNOWN"},{status:502})}
}
