import json, sys
from pathlib import Path
from zipfile import ZipFile
import numpy as np
import pandas as pd
from trading_lab.sepaul_archive import verify_archive, read_native_member
from trading_lab.historical_manifest import aggregate
from trading_lab.sepaul_audit import audit_native_bars

def run(raw, rr, cost):
    m5,_=aggregate(raw,5); m15,_=aggregate(raw,15); h1,_=aggregate(raw,60)
    m5=m5.set_index('timestamp'); m15=m15.set_index('timestamp'); h1=h1.set_index('timestamp')
    # Tokyo 09:00–15:00 = UTC 00:00–06:00. Require all 360 M1 observations.
    asian=raw[raw.time.dt.hour<6].groupby(raw.time.dt.floor('D')).agg(hi=('high','max'),lo=('low','min'),n=('close','size'))
    lv=asian.reindex(m5.index.floor('D')); lv.index=m5.index
    trend=(h1.close.ewm(span=20,min_periods=50).mean()-h1.close.ewm(span=50,min_periods=50).mean()).reindex(m5.index,method='ffill')
    confirm=(m15.close-m15.open).reindex(m5.index,method='ffill')
    eligible=(m5.index.hour>=6)&(m5.index.hour<16)&(lv.n==360)
    buy=eligible&(m5.low<lv.lo)&(m5.close>lv.lo)&(trend>0)&(confirm>0)
    sell=eligible&(m5.high>lv.hi)&(m5.close<lv.hi)&(trend<0)&(confirm<0)
    a=raw.set_index('time'); ts=a.index; o,h,l,c=[a[k].to_numpy() for k in ['open','high','low','close']]
    balance=250.; trades=[]; blocked=0; last=-1; used=set()
    for t in m5.index[buy|sell]:
        i=ts.searchsorted(t)
        if i>=len(ts) or ts[i]!=t or i<=last or t.date() in used: continue
        side=1 if buy.loc[t] else -1
        # bid-based candles; model fixed round-trip spread/slippage, no overnight.
        entry=o[i]+side*cost/2; stop=float(m5.loc[t,'low' if side==1 else 'high'])-side*.05
        dist=side*(entry-stop)
        if dist<=0: continue
        risk=balance*.005
        lots=np.floor(risk/(100*(dist+cost/2))/.01+1e-12)*.01
        if lots<.01 or entry*100*lots/100>balance: blocked+=1; continue
        target=entry+side*rr*dist
        end=ts.searchsorted(t.floor('D')+pd.Timedelta(hours=20))
        if end<=i: continue
        for j in range(i,end):
            # executable exit proxy shifted by half round-trip cost; gaps use adverse open.
            exo=o[j]-side*cost/2
            exl=l[j]-side*cost/2; exh=h[j]-side*cost/2
            hit_sl=exl<=stop if side==1 else exh>=stop
            hit_tp=exh>=target if side==1 else exl<=target
            if hit_sl:
                exitp=min(stop,exo) if side==1 else max(stop,exo); reason='SL'; break
            if hit_tp: exitp=target; reason='TP'; break
            if j==end-1: exitp=c[j]-side*cost/2; reason='TIME'
        pnl=side*(exitp-entry)*100*lots
        balance+=pnl; last=j; used.add(t.date())
        trades.append(dict(entry_time=str(t),exit_time=str(ts[j]+pd.Timedelta(minutes=1)),side=side,entry=entry,exit=exitp,stop=stop,target=target,lots=lots,pnl=pnl,balance=balance,reason=reason,risk_fraction=.005,rr=rr,cost=cost))
    return pd.DataFrame(trades),blocked

def metrics(p, initial=250):
    p=np.asarray(p,float); eq=np.r_[initial,initial+np.cumsum(p)]; dd=1-eq/np.maximum.accumulate(eq)
    return dict(n=len(p),net=float(p.sum()),win_rate=float((p>0).mean()*100) if len(p) else None,pf=float(p[p>0].sum()/-p[p<0].sum()) if (p<0).any() else None,max_dd=float(dd.max()*100),final=float(eq[-1]))
def main():
    path=Path(sys.argv[1]); out=Path(sys.argv[2]); out.mkdir(exist_ok=True)
    verify_archive(path.read_bytes())
    with ZipFile(path) as z: raw=read_native_member(z,'m1')
    audit=audit_native_bars(raw,1)
    assert all(audit[k]==0 for k in ('duplicates','out_of_order','off_grid','invalid_ohlc','invalid_tick_volume'))
    raw['time']=pd.to_datetime(raw.time,utc=True)
    raw=raw[(raw.time>='2021-01-01')&(raw.time<'2026-01-01')].copy()
    report={}
    for rr in (1.5,2):
      for cost in (.4,.8):
        key=f'rr{rr}_cost{cost}'; df,blocked=run(raw,rr,cost)
        df.to_csv(out/f'{key}.csv',index=False)
        if df.empty: report[key]={'n':0,'blocked':blocked}; continue
        date=pd.to_datetime(df.exit_time,utc=True); df['year']=date.dt.year
        p=df.pnl; is_=df[df.year<=2023]; oos=df[df.year>=2024]
        stats=metrics(p); stats.update(blocked=blocked,monthly=p.size/60,IS=metrics(is_.pnl),OOS=metrics(oos.pnl,250+is_.pnl.sum()),yearly={str(y):metrics(df[df.year==y].pnl,250+df[df.year<y].pnl.sum()) for y in range(2021,2026)})
        # Expanding chronology, fixed rule; no parameter selection in folds.
        stats['walk_forward']={str(y):metrics(df[df.year==y].pnl,250+df[df.year<y].pnl.sum()) for y in (2023,2024,2025)}
        # Circular block resampling of realized OOS fractional returns, not broker-resized paths.
        frac=(oos.pnl/(oos.balance-oos.pnl)).to_numpy(); rng=np.random.default_rng(42)
        if len(frac):
            n=len(frac); idx=(rng.integers(0,n,size=(1000,(n+9)//10,1))+np.arange(10))%n
            paths=250*np.cumprod(1+frac[idx.reshape(1000,-1)[:,:n]],axis=1)
            peaks=np.maximum.accumulate(np.c_[np.full(1000,250),paths],axis=1)[:,1:]
            stats['MC']={'final_p05_p50_p95':np.quantile(paths[:,-1],[.05,.5,.95]).tolist(),'dd_p95':float(np.quantile((1-paths/peaks).max(axis=1),.95)*100),'loss_probability':float((paths[:,-1]<250).mean())}
        daily=df.set_index(date).pnl.resample('D').sum().reindex(pd.date_range('2021-01-01','2025-12-31',tz='UTC'),fill_value=0)
        for freq in ('D','W','ME','YE'): daily.resample(freq).sum().to_csv(out/f'{key}_{freq}.csv')
        report[key]=stats
    (out/'summary.json').write_text(json.dumps(report,indent=2,allow_nan=False))
if __name__=='__main__': main()
