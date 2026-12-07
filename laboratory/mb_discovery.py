"""Exploratory fixed-rule MB02–10. No untouched holdout in dataset."""
import json
from pathlib import Path
from zipfile import ZipFile
import numpy as np
import pandas as pd
from trading_lab.sepaul_archive import verify_archive, read_native_member
from trading_lab.historical_manifest import aggregate
from mb01 import metrics

def signals(raw):
    m,_=aggregate(raw,5); m=m.set_index('timestamp')
    q,_=aggregate(raw,15); q=q.set_index('timestamp')
    h,_=aggregate(raw,60); h=h.set_index('timestamp')
    c=m.close; rng=m.high-m.low
    atr=rng.rolling(24).mean().shift()
    fast=h.close.ewm(span=20,min_periods=50).mean()
    slow=h.close.ewm(span=50,min_periods=50).mean()
    trend=np.sign(fast-slow).reindex(m.index,method='ffill')
    mom=np.sign(q.close-q.open).reindex(m.index,method='ffill')
    hi=m.high.shift().rolling(12).max(); lo=m.low.shift().rolling(12).min()
    br=np.where(c>hi,1,np.where(c<lo,-1,0))
    rev=np.where((m.low<lo)&(c>lo),1,np.where((m.high>hi)&(c<hi),-1,0))
    london=m.index.tz_convert('Europe/London').hour
    ny=m.index.tz_convert('America/New_York').hour
    z=(c-c.rolling(24).mean().shift())/c.rolling(24).std().shift()
    regime=atr>atr.rolling(288).median().shift()
    pull=np.where((trend>0)&(m.low<c.ewm(span=20).mean())&(c>m.open),1,np.where((trend<0)&(m.high>c.ewm(span=20).mean())&(c<m.open),-1,0))
    a={'MB02':np.where((london>=8)&(london<11),rev,0),
       'MB03':np.where((ny>=8)&(ny<12),br,0),
       'MB04':np.where(atr<atr.rolling(288).quantile(.25).shift(),br,0),
       'MB05':np.where(rng>2*atr,br,0),
       'MB06':pull,'MB07':np.where(z<-2,1,np.where(z>2,-1,0)),
       'MB08':np.where(regime,br,rev),
       'MB09':br,'MB10':np.where(regime,pull,rev)}
    for k,v in a.items(): a[k]=pd.Series(np.where((v==trend)&(v==mom),v,0),index=m.index)
    return m,atr,a

def simulate(raw,m,atr,sig,rr,cost,initial=250,start='2021',end='2026'):
    ts=pd.DatetimeIndex(raw.time); o,h,l,c=[raw[k].to_numpy() for k in ['open','high','low','close']]
    bal=initial; peak=bal; dd=0.; last=-1; blocked=0; trades=[]
    half=cost/2
    for t,s in sig[(sig!=0)&(sig.index>=pd.Timestamp(start,tz='UTC'))&(sig.index<pd.Timestamp(end,tz='UTC'))].items():
        i=ts.searchsorted(t)
        if i>=len(ts) or ts[i]!=t or i<=last or not 6<=t.hour<18: continue
        dist=max(.1,float(atr.loc[t]))
        if not np.isfinite(dist): continue
        entry=o[i]+s*half
        # SL distance from executable entry, never less than spread plus tick.
        dist=max(dist,cost+.01); stop=entry-s*dist; target=entry+s*rr*dist
        lot=np.floor((bal*.005)/(dist*100)/.01+1e-12)*.01
        if lot<.01 or entry*100*lot/100>bal: blocked+=1; continue
        end_i=min(ts.searchsorted(t.floor('D')+pd.Timedelta(hours=20)),i+120)
        if end_i<=i: continue
        # Mark at observed minute closes, conservative adverse gap stop.
        for j in range(i,end_i):
            op=o[j]-s*half; low=l[j]-s*half; high=h[j]-s*half
            sl=low<=stop if s==1 else high>=stop
            tp=high>=target if s==1 else low<=target
            if sl: ex=min(stop,op) if s==1 else max(stop,op); reason='SL'
            elif tp: ex=target; reason='TP'
            elif j==end_i-1: ex=c[j]-s*half; reason='TIME'
            else:
                equity=bal+s*(c[j]-s*half-entry)*100*lot
                peak=max(peak,equity); dd=max(dd,1-equity/peak); continue
            pnl=s*(ex-entry)*100*lot; bal+=pnl; peak=max(peak,bal); dd=max(dd,1-bal/peak)
            last=j; trades.append((t,ts[j]+pd.Timedelta(minutes=1),int(s),entry,ex,dist,lot,pnl,bal,reason));break
    d=pd.DataFrame(trades,columns=['entry_time','exit_time','side','entry','exit','risk_distance','lots','pnl','balance','reason'])
    return d,blocked,dd*100

def main():
    path=Path('sepaul.zip'); verify_archive(path.read_bytes())
    with ZipFile(path) as z: raw=read_native_member(z,'m1')
    raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
    m,atr,sigs=signals(raw); out=Path('mb_discovery_out');out.mkdir(exist_ok=True)
    results=[]
    for name,sig in sigs.items():
      for rr in (1.5,2):
       for cost in (.4,.8):
        d,b,dd=simulate(raw,m,atr,sig,rr,cost)
        key=f'{name}_{rr}_{cost}';d.to_csv(out/f'{key}.csv',index=False)
        is_=d[d.entry_time<pd.Timestamp('2024',tz='UTC')] if len(d) else d
        oos=d[d.entry_time>=pd.Timestamp('2024',tz='UTC')] if len(d) else d
        row=dict(strategy=name,rr=rr,cost=cost,**metrics(d.pnl),blocked=b,mtm_dd=dd,monthly=len(d)/60,oos_n=len(oos),oos_net=float(oos.pnl.sum()),oos_pf=metrics(oos.pnl)['pf'],is_net=float(is_.pnl.sum()))
        results.append(row)
    pd.DataFrame(results).to_csv(out/'summary.csv',index=False)
if __name__=='__main__': main()
