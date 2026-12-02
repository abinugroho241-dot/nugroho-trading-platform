// Browser ESE research monitor. Frozen engine.mjs is never altered.
import {MODEL,createEngine} from "./engine.mjs";
export const MIN_BARS=15000,MIN_H1=250,MAX_BARS=100000,MAX_AGE=120,VERSION=1;
const validRow=r=>Array.isArray(r)&&r.length===5&&Number.isSafeInteger(r[0])&&r[0]>0&&r.slice(1).every(Number.isFinite)&&r[3]>0&&r[3]<=Math.min(r[1],r[4])&&r[2]>=Math.max(r[1],r[4]);
const same=(a,b)=>a.every((x,i)=>x===b[i]);
export function rowsFromSeries(series,now){
 if(series?.provider!=="biquote"||series.symbol!=="XAU/USD"||series.interval!=="1min"||!Array.isArray(series.candles))throw Error("WRONG_FEED");
 const cutoff=Math.floor(now/60000),active=series.currentCandle?Date.parse(series.currentCandle.date)/60000:cutoff;
 const rows=series.candles.map(c=>[Date.parse(c.date)/60000,c.open,c.high,c.low,c.close]);
 if(rows.some(r=>!validRow(r)||r[0]>=cutoff||r[0]>=active))throw Error("UNCONFIRMED_OR_INVALID_BAR");
 return rows;
}
export function emptyState(){return {version:VERSION,rows:[],start:null,lastProcessed:null,events:[],conflict:false}}
const tradeFields=p=>({side:p.side,entryTime:p.entryTime,entry:p.entry,sl:p.sl,tp:p.tp,score:p.score,session:p.session});
const stamp=(kind,p,m,now)=>({id:kind+":"+p.entryTime+":"+m,kind,minute:m,...tradeFields(p),fresh:now-m*60000>=0&&now-m*60000<=MAX_AGE*1000});
export function advance(previous,incoming,now){
 if(!Number.isFinite(now)||!Array.isArray(incoming)||incoming.some(r=>!validRow(r)||r[0]>=Math.floor(now/60000)))throw Error("INVALID_CONFIRMED_BARS");
 if(previous.version!==VERSION||!Array.isArray(previous.rows)||!Array.isArray(previous.events))throw Error("STATE_VERSION_MISMATCH");
 const map=new Map(previous.rows.map(r=>[r[0],r]));let conflict=previous.conflict;
 for(const r of incoming){const old=map.get(r[0]);if(previous.start!==null){if(old&&!same(old,r)){conflict=true;continue}if(!old&&r[0]+1<=(previous.lastProcessed??0))continue}map.set(r[0],r);}
 const rows=[...map.values()].sort((a,b)=>a[0]-b[0]);
 const h1=new Set(rows.map(r=>Math.floor(r[0]/60))).size-1;
 const last=rows.at(-1)?.[0]??null;
 const fresh=last!==null&&now-(last+1)*60000>=0&&now-(last+1)*60000<=MAX_AGE*1000;
 const base={...previous,rows,conflict};
 const view=(state,status,position=null,events=state.events,newEvents=[],processed=state.lastProcessed)=>({state,view:{status,bars:rows.length,h1:Math.max(0,h1),last,processed,start:state.start,position,events:events.slice(-100),newEvents}});
 if(rows.length>MAX_BARS)return view(previous,"CAPACITY_LIMIT");
 if(conflict)return view(base,"CONFIRMED_REVISION");
 if(previous.start===null){
  if(rows.length<MIN_BARS||h1<MIN_H1)return view(base,"WARMING_UP");
  if(!fresh)return view(base,"STALE_FEED");
  // Warm up on the same provider. Explicit flat starting state; no retrospective entries.
  return view({...base,start:last+2,lastProcessed:last+1},"ARMED_FLAT");
 }
 // Replay from stable anchor. Do not silently skip any missing minute after activation.
 let safeCount=rows.length,gap=false;
 for(let i=1;i<rows.length;i++)if(rows[i][0]+1>=previous.start&&rows[i][0]!==rows[i-1][0]+1){safeCount=i;gap=true;break}
 const safe=rows.slice(0,safeCount);
 if(!safe.length)return view(base,"GAP_BLOCKED");
 const engine=createEngine(MODEL,{start:previous.start,end:Math.max(previous.start+1,safe.at(-1)[0]+1),lot:.01,capital:1000,currency:"USD",rate:1,spread:.32});
 for(const r of safe)engine.step(...r);
 const result=engine.result(),position=result.open?tradeFields(result.open):null;
 const candidates=[];
 for(const p of result.trades){
  candidates.push(stamp(p.side===1?"BUY":"SELL",p,p.entryTime,now));
  // Engine uses OHLC path assumptions. A gap or dual touch is not a broker fill.
  const exitKind=p.side*(p.exit-p.entry)>0?"TP":"SL";
  candidates.push({...stamp(exitKind,p,p.exitTime,now),exit:p.exit});
 }
 if(result.open)candidates.push(stamp(result.open.side===1?"BUY":"SELL",result.open,result.open.entryTime,now));
 candidates.sort((a,b)=>a.minute-b.minute||((a.kind==="TP"||a.kind==="SL")?-1:1));
 const known=new Set(previous.events.map(e=>e.id)),newEvents=candidates.filter(e=>e.minute>(previous.lastProcessed??0)&&!known.has(e.id)).map(e=>({...e,fresh:e.fresh&&!gap&&fresh}));
 // Replay during a missed window is explicitly marked recovered, never re-announced as fresh.
 const events=[...previous.events,...newEvents].slice(-500);
 const state={...base,lastProcessed:Math.max(previous.lastProcessed??0,safe.at(-1)[0]+1),events};
 const status=gap?"GAP_BLOCKED":!fresh?"STALE_FEED":"MONITORING_SIMULATION";
 return view(state,status,position,events,status==="MONITORING_SIMULATION"?newEvents.filter(e=>e.fresh):[],state.lastProcessed);
}
