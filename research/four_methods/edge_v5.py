import argparse,pathlib,json,hashlib
import numpy as np
import pandas as pd
from scipy.stats import false_discovery_control
from edge_v4 import block_p
from edge_v2 import bars,atr
from backtest import load

def clock_audit(d,ref):
    a=bars(d,60);a.index=a.index-pd.Timedelta(hours=1)
    rows=[]
    for shift in range(-4,5):
        x=a.close.copy();x.index=x.index+pd.Timedelta(hours=shift)
        j=pd.concat([x.rename('a'),ref.close.rename('b')],axis=1).dropna()
        j['err']=(j.a-j.b).abs()
        for month,g in j.groupby(j.index.strftime('%Y-%m')):
            rows.append(dict(month=month,shift=shift,n=len(g),median_error=g.err.median(),p90=g.err.quantile(.9)))
    return pd.DataFrame(rows)

def exits(t,ids,horizon):
    j=ids+1;ok=(j<len(t))&(t[np.minimum(j,len(t)-1)]-t[ids]==1)
    ids=ids[ok];j=j[ok]
    k=np.searchsorted(t,t[j]+horizon)
    ok=k<len(t)
    ids,j,k=ids[ok],j[ok],k[ok]
    # first observed open after scheduled exit, including gaps
    keep=[];last=-1
    for n,i in enumerate(j):
        if i>last:keep.append(n);last=k[n]
    return ids[keep],j[keep],k[keep]

def signals(b,tf):
    c,o,h,l=b.close,b.open,b.high,b.low;a=atr(b)
    # count completed bars, not uninterrupted wall clock; reject stale last bar
    recent=b.index.to_series().diff().le(pd.Timedelta(minutes=tf*2))
    r=c-c.shift(3);hi=h.shift().rolling(20).max();lo=l.shift().rolling(20).min()
    trend=c.ewm(span=20).mean()-c.ewm(span=50).mean()
    for name,buy,sell in [('momentum',r>a,r<-a),('mean_reversion',r<-a,r>a),('volatility_expansion',(h-l>1.5*a.shift())&(c>o),(h-l>1.5*a.shift())&(c<o)),('liquidity_sweep',(l<lo)&(c>lo),(h>hi)&(c<hi)),('breakout',c>hi,c<lo),('trend_continuation',(trend>a*.2)&(c>o)&(l<=c.shift()),(trend<-a*.2)&(c<o)&(h>=c.shift()))]:
        yield name,np.where(recent&buy&~sell,1,np.where(recent&sell&~buy,-1,0))

def stats(g,months,fee):
    x=g.gross.to_numpy()-fee
    m=pd.Series(x,index=g.month).groupby(level=0).sum().reindex(months,fill_value=0)
    loss=-x[x<0].sum()
    p=max(block_p(m,seed=42,B=19999,block=b) for b in (3,6,12)) if len(x) else 1.
    random=[]
    for seed in (11,23,42,71,101):
        rng=np.random.default_rng(seed);random.append(float(np.mean(g.gross.to_numpy()*g.side.to_numpy()*rng.choice([-1,1],len(x)))-fee) if len(x) else np.nan)
    return dict(n=len(x),gross=g.gross.mean(),net=x.mean() if len(x) else np.nan,pf=x[x>0].sum()/loss if loss else np.nan,wr=(x>0).mean() if len(x) else np.nan,positive_months=(m>0).mean(),p=p,random_mean=np.mean(random),random_max=np.max(random)),m

def main():
    p=argparse.ArgumentParser();p.add_argument('--data',nargs='+',required=True);p.add_argument('--reference',required=True);p.add_argument('--out',required=True);args=p.parse_args()
    out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    d=load(args.data,out);t=d.index.asi8//60_000_000_000;o=d.open.to_numpy(float)
    assert np.all(np.diff(t)>0)
    ref=pd.read_csv(args.reference);ref.index=pd.to_datetime(ref.time,utc=True)
    clock_audit(d,ref).to_csv(out/'clock_monthly.csv',index=False)
    gaps=np.diff(t);i=np.flatnonzero(gaps>1)
    pd.DataFrame(dict(before=d.index[i],after=d.index[i+1],missing_minutes=gaps[i]-1,weekend_crossing=[(b-a).days>=1 and any((a+pd.Timedelta(days=k)).weekday()>=5 for k in range(min((b-a).days+1,8))) for a,b in zip(d.index[i],d.index[i+1])])).to_csv(out/'gaps.csv',index=False)
    d.groupby(d.index.strftime('%Y-%m-%d')).size().to_csv(out/'daily_coverage.csv')
    (out/'audit_limits.json').write_text(json.dumps(dict(reference_sha256=hashlib.sha256(pathlib.Path(args.reference).read_bytes()).hexdigest(),clock='relative shift only; no correction or certification',calendar='weekend heuristic only; holidays and outages unresolved',cost='scenario only; Exness actual bid ask not supplied',validation='reused historical periods; exploratory',bootstrap='monthly circular blocks 3,6,12; max p; BY',gap_exit='first observed open at or after scheduled exit'),indent=2))
    rows=[];monthly=[];val=[];coverage=[];ledgers=[]
    for tf in (30,60,240):
      b=bars(d,tf);end=b.index.asi8//60_000_000_000-1;ix=np.searchsorted(t,end);valid=(ix<len(t))&(t[np.minimum(ix,len(t)-1)]==end)
      coverage.append(dict(tf=tf,complete=len(b),valid=int(valid.sum())))
      for method,s in signals(b,tf):
       for direction in (0,1,-1):
        ids0=ix[valid&(s!=0)&((s==direction) if direction else True)]
        side0=s[valid&(s!=0)&((s==direction) if direction else True)]
        for horizon in (15,30,60,120):
         ids,j,k=exits(t,ids0,horizon);side=side0[np.searchsorted(ids0,ids)]
         g=pd.DataFrame(dict(signal=d.index[ids],entry=d.index[j],exit=d.index[k],side=side,gross=(o[k]-o[j])*side,month=d.index[j].strftime('%Y-%m'),duration=t[k]-t[j]))
         key=dict(tf=tf,method=method,direction=direction,horizon=horizon);idx=len(rows)
         dev=g[(g.entry<'2015-01-01')&(g.exit<'2015-01-01')]
         st,m=stats(dev,pd.period_range('2004-06','2014-12',freq='M').astype(str),.42)
         rows.append(dict(id=idx,**key,**st));monthly.extend(dict(id=idx,month=a,net=b) for a,b in m.items())
         if st['n']>=300 and st['net']>0:ledgers.append(g.assign(id=idx))
      print('completed',tf,flush=True)
    tab=pd.DataFrame(rows);tab['q']=false_discovery_control(tab.p.to_numpy(),method='by');tab.to_csv(out/'discovery.csv',index=False)
    pd.DataFrame(monthly).to_csv(out/'monthly.csv',index=False);pd.DataFrame(coverage).to_csv(out/'coverage_tf.csv',index=False)
    for g in ledgers:
      idx=int(g.id.iloc[0]);g.to_csv(out/f'ledger_{idx}.csv.gz',index=False,compression='gzip')
      if tab.loc[idx,'q']>.05:continue
      for y0,y1 in [(2015,2021),(2021,2027)]:
       x=g[(g.entry>=f'{y0}-01-01')&(g.exit<f'{y1}-01-01')]
       for fee in (0.,.36,.42,.63,.84):
        st,_=stats(x,pd.period_range(f'{y0}-01',min(f'{y1-1}-12','2026-11'),freq='M').astype(str),fee)
        val.append(dict(id=idx,start=y0,end=y1,fee=fee,**st))
    pd.DataFrame(val,columns=['id','start','end','fee','n','gross','net','pf','wr','positive_months','p','random_mean','random_max']).to_csv(out/'validation.csv',index=False)
    print('hypotheses',len(tab),'active',int((tab.n>0).sum()),'positive',int((tab.net>0).sum()),'eligible',int(((tab.q<=.05)&(tab.n>=300)&(tab.net>0)).sum()),'validation',len(val))
if __name__=='__main__':main()
