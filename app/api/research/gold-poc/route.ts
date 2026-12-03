import {parseGoldM1Archive,ARCHIVE_URL,SOURCE_PAGE} from "../../../../lib/market/sepaul-archive";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
type Bar={t:number,o:number,h:number,l:number,c:number,v:number,n:number};
type Profile={poc:number,vah:number,val:number,low:number,high:number};
type Setup={p:Profile,confirmed:number,broken:number};
type Pending={t:number,sl:number,p:Profile,signal:number};
type Pos={entry:number,sl:number,tp:number,t:number,oz:number,risk:number,p:Profile,signal:number};
const DAY=1440,INITIAL=100000,COST=.42,TICK=.01;
const rnd=(n:number)=>Math.round(n*1e6)/1e6;
const iso=(t:number)=>new Date(t*60000).toISOString();
function aggregate(raw:Bar[],width:number){const out:Bar[]=[];for(const b of raw){const t=Math.floor(b.t/width)*width,p=out.at(-1);if(p&&p.t===t){p.h=Math.max(p.h,b.h);p.l=Math.min(p.l,b.l);p.c=b.c;p.v+=b.v;p.n++}else out.push({...b,t,n:1})}return out}
function profile(b:Bar[]):Profile|null{
 const low=Math.min(...b.map(x=>x.l)),high=Math.max(...b.map(x=>x.h)),step=(high-low)/32;if(!(step>0))return null;
 const hist=Array<number>(32).fill(0);
 for(const x of b){if(x.v<=0)continue;if(x.h===x.l){hist[Math.max(0,Math.min(31,Math.floor((x.c-low)/step)))]+=x.v;continue}
 for(let j=0;j<32;j++){const overlap=Math.max(0,Math.min(x.h,low+(j+1)*step)-Math.max(x.l,low+j*step));hist[j]+=x.v*overlap/(x.h-x.l)}}
 const total=hist.reduce((a,v)=>a+v,0);if(!(total>0))return null;
 let p=0;for(let j=1;j<32;j++)if(hist[j]>hist[p])p=j;
 let lo=p,hi=p,acc=hist[p];while(acc<.7*total&&(lo>0||hi<31)){if(hi===31||(lo>0&&hist[lo-1]>=hist[hi+1]))acc+=hist[--lo];else acc+=hist[++hi]}
 return {poc:low+(p+.5)*step,val:low+lo*step,vah:low+(hi+1)*step,low,high};
}
function run(raw:Bar[],year:number,cost:number,ledger:boolean){
 const bars=aggregate(raw,5),daily=aggregate(raw,DAY),atr:number[]=[],ema:number[]=[],dAtr:number[]=[],dSma:number[]=[],regime:boolean[]=[];
 let a=0,e=0,da=0,sum=0;for(let i=0;i<daily.length;i++){const b=daily[i],prev=daily[i-1]??b,tr=Math.max(b.h-b.l,Math.abs(b.h-prev.c),Math.abs(b.l-prev.c));da=i<14?(da*i+tr)/(i+1):(da*13+tr)/14;dAtr.push(da);sum+=b.c;if(i>=200)sum-=daily[i-200].c;dSma.push(i>=199?sum/200:NaN);const s=dAtr.slice(Math.max(0,i-20),i).sort((x,y)=>x-y),med=s.length===20?(s[9]+s[10])/2:NaN;regime.push(i>=199&&b.c>dSma[i]&&da>=.5*med&&da<=2*med)}
 for(let i=0;i<bars.length;i++){const b=bars[i],p=bars[i-1]??b,tr=Math.max(b.h-b.l,Math.abs(b.h-p.c),Math.abs(b.l-p.c));a=i<14?(a*i+tr)/(i+1):(a*13+tr)/14;e=i?e+(b.c-e)*2/51:b.c;atr.push(a);ema.push(e)}
 const start=Date.UTC(year,0,1)/60000,end=Date.UTC(year+1,0,1)/60000;
 let di=-1,ri=0,eq=INITIAL,peak=eq,dd=0,setup:Setup|null=null,pending:Pending|null=null,pos:Pos|null=null,lastLow=-1,month="",monthR=0,day=-1,blocked=0,ambiguous=0,profiles=0,breakouts=0,signals=0;
 const trades:{entryTime:string,exitTime:string,entry:number,sl:number,tp:number,exit:number,oz:number,net:number,R:number,equity:number,reason:string,poc:number,vah:number,val:number,signalTime:string}[]=[];
 const reasons:Record<string,number>={};const reject=(k:string)=>{reasons[k]=(reasons[k]??0)+1};
 function mark(v:number){peak=Math.max(peak,v);dd=Math.max(dd,(peak-v)/peak)}
 function close(p:Pos,px:number,t:number,why:string){const net=(px-p.entry-cost)*p.oz,R=net/p.risk;eq+=net;monthR+=R;mark(eq);trades.push({entryTime:iso(p.t),exitTime:iso(t),entry:p.entry,sl:p.sl,tp:p.tp,exit:px,oz:p.oz,net:rnd(net),R:rnd(R),equity:rnd(eq),reason:why,poc:rnd(p.p.poc),vah:rnd(p.p.vah),val:rnd(p.p.val),signalTime:iso(p.signal)});pos=null}
 for(let i=0;i<bars.length;i++){
 const x=bars[i],today=Math.floor(x.t/DAY),minute=x.t-today*DAY;
 while(di+1<daily.length&&daily[di+1].t+DAY<=x.t)di++;
 if(today!==day){day=today;setup=null;pending=null;lastLow=-1}
 const currentMonth=iso(x.t).slice(0,7);if(currentMonth!==month){month=currentMonth;monthR=0}
 if(pending){const p:Pending=pending;pending=null;if(!pos&&x.t===p.t&&x.t>=start&&x.t<end&&x.n>0&&monthR>-2&&di>=199&&regime[di]&&x.o>p.sl&&x.o>p.p.poc){
 const risk=x.o-p.sl+cost,oz=Math.floor(Math.min(eq*.01/risk,eq*4/x.o));const tp=Math.ceil((x.o+2*risk+cost)/TICK-1e-8)*TICK;
 if(oz>=1){pos={entry:x.o,sl:p.sl,tp,t:x.t,oz,risk:risk*oz,p:p.p,signal:p.signal}}else reject("lot_or_exposure")
 }else reject("entry_revalidation")}
 while(ri<raw.length&&raw[ri].t<x.t+5){const z=raw[ri++];if(!pos)continue;const p:Pos=pos;
 if(z.t>=end||Math.floor(z.t/DAY)!==Math.floor(p.t/DAY)||z.t%DAY>=1255||z.t-p.t>=120){close(p,z.o,z.t,"TIME");continue}
 const sl=z.l<=p.sl,tp=z.h>=p.tp;if(sl&&tp)ambiguous++;
 if(sl){close(p,Math.min(z.o,p.sl),z.t+1,"SL");continue}
 if(tp){close(p,p.tp,z.t+1,"TP");continue}
 mark(eq+(z.c-p.entry-cost)*p.oz)
 }
 if(x.t<start||x.t>=end||i<60||di<199||!regime[di]||minute<420||minute>=1140||x.n!==5){setup=null;continue}
 // Confirm a pivot only after 3 complete bars on each side, within same UTC day.
 if(i>=6){const k=i-3,w=bars.slice(k-3,k+4),b=bars[k];if(w.every((q,j)=>q.n===5&&q.t===w[0].t+j*5&&Math.floor(q.t/DAY)===today)){
 if(w.every((q,j)=>j===3||b.l<q.l))lastLow=k;
 if(lastLow>=0&&k-lastLow>=6&&k-lastLow<=60&&w.every((q,j)=>j===3||b.h>q.h)&&b.h>bars[lastLow].l&&b.c>bars[lastLow].c){
 const leg=bars.slice(lastLow,k+1);if(leg.every((q,j)=>q.n===5&&q.t===leg[0].t+j*5)){const p=profile(leg);if(p&&p.high-p.low>=atr[k]){setup={p,confirmed:i,broken:-1};profiles++}}}}}
 if(pos||!setup)continue;
 const s:Setup=setup,p=s.p;if(i-s.confirmed>48||x.c<p.val){setup=null;continue}
 if(s.broken<0){if(i>s.confirmed&&x.c>p.vah&&bars[i-1].c<=p.vah){s.broken=i;breakouts++}continue}
 if(i-s.broken>12){setup=null;continue}
 if(i>s.broken&&x.l<=p.poc+.15*atr[i]&&x.h>=p.poc&&x.c>p.poc&&x.c>x.o&&x.c>ema[i]){signals++;setup=null;if(monthR<=-2){blocked++;continue}const sl=Math.floor((Math.min(p.val,x.l)-.1*atr[i])/TICK+1e-8)*TICK;if(sl>0&&sl<x.c)pending={t:x.t+5,sl,p,signal:x.t+5}}
 }
 if(pos){const b=raw.at(-1)!;close(pos,b.c,b.t+1,"END")}
 const wins=trades.filter(t=>t.net>0),loss=trades.filter(t=>t.net<0),gp=wins.reduce((s,t)=>s+t.net,0),gl=-loss.reduce((s,t)=>s+t.net,0);
 const monthly=Array.from({length:12},(_,i)=>{const month=year+"-"+String(i+1).padStart(2,"0"),ts=trades.filter(t=>t.exitTime.slice(0,7)===month);return{month,trades:ts.length,wins:ts.filter(t=>t.net>0).length,net:rnd(ts.reduce((s,t)=>s+t.net,0)),R:rnd(ts.reduce((s,t)=>s+t.R,0))}});
 let balance=INITIAL;const equity=monthly.map(m=>({month:m.month,balance:rnd(balance+=m.net)}));
 return {year,source:SOURCE_PAGE,warmupBars:raw.filter(b=>b.t<start).length,barsM1:raw.filter(b=>b.t>=start&&b.t<end).length,volumePositive:raw.filter(b=>b.t>=start&&b.t<end&&b.v>0).length,profiles,breakouts,signals,blocked,ambiguous,reasons,n:trades.length,w:wins.length,wr:trades.length?wins.length/trades.length:null,net:rnd(eq-INITIAL),ending:rnd(eq),gp,gl,pf:gl?gp/gl:null,maxDD:dd,expectancyR:trades.length?trades.reduce((s,t)=>s+t.R,0)/trades.length:null,monthly,equity,...(ledger?{trades}:{})}
}
export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="feature/gold-poc-research")return Response.json({error:"PREVIEW_ONLY"},{status:403});
 const q=new URL(request.url).searchParams,year=Number(q.get("year")??2025),cost=Number(q.get("cost")??COST);
 if(![2022,2023,2024,2025].includes(year)||![0,.42,.84].includes(cost))return Response.json({error:"INVALID_YEAR_OR_COST",supported:[2022,2023,2024,2025]},{status:400});
 try{const res=await fetch(ARCHIVE_URL,{signal:AbortSignal.timeout(45000),cache:"no-store"});if(!res.ok)throw Error("ARCHIVE_HTTP_"+res.status);const zip=new Uint8Array(await res.arrayBuffer());
 const raw:Bar[]=[];for(const y of [year-1,year]){const data=parseGoldM1Archive(zip,y);for(const c of data.series.candles){if(c.volume===null||c.volume===undefined||!Number.isFinite(c.volume)||c.volume<0)throw Error("TICK_VOLUME_REQUIRED");raw.push({t:Date.parse(c.date)/60000,o:c.open,h:c.high,l:c.low,c:c.close,v:c.volume,n:1})}}
 if(!raw.some(b=>b.v>0))throw Error("NO_POSITIVE_TICK_VOLUME");
 return Response.json({status:"PASS",version:"Gold POC independent V1.0",cost,config:{timeframe:"M5",trend:"previous UTC D1 close > SMA200",atr:"previous D1 ATR14 / prior 20-day median 0.5–2",pivot:3,bins:32,valueArea:.7,profile:"uniform M5 tick count allocation across high-low",legBars:"6–60 between pivots",retestBars:12,profileExpiry:48,risk:.01,monthlyStopR:-2,rrNet:2,entryUTC:"07:00–19:00",exitUTC:"20:55",maxHoldMinutes:120,exposureCap:4,initial:INITIAL},limitations:["Independent hypothesis; proprietary source signals unavailable","M5 OHLC tick-volume approximation, not tick-by-price exchange volume","UTC calendar, no audited holidays, fixed cost proxy, no live orders","Annual independent account reset; prior year warmup; estimated margin/exposure, no swap","Monthly stop blocks later entries, not guaranteed maximum loss"],...run(raw,year,cost,q.get("ledger")==="1")});
 }catch(e){return Response.json({status:"ERROR",error:e instanceof Error?e.message:"UNKNOWN"},{status:502})}
}
