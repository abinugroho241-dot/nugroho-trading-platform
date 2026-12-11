import argparse, pathlib, itertools
import numpy as np
import pandas as pd
from scipy.stats import t as student, false_discovery_control
from numba import njit
from backtest import load

@njit
def execute(t,o,h,l,idx,side,dist,rr,fee,hold):
    rows=[]
    last=-1
    for n in range(len(idx)):
        i=idx[n]+1
        if i<=last or i>=len(t) or t[i]-t[i-1]!=1: continue
        s=side[n]; e=o[i]; risk=dist[n]
        if not np.isfinite(risk) or risk<.8 or risk>4: continue
        sl=e-s*risk; tp=e+s*(rr*(risk+fee)+fee)
        for k in range(i,len(t)):
            if (k>i and t[k]-t[k-1]!=1) or (hold>0 and t[k]-t[i]>=hold):
                x=o[k]; reason=3
            elif s*(o[k]-sl)<=0:
                x=o[k]; reason=1
            elif (s==1 and l[k]<=sl) or (s==-1 and h[k]>=sl):
                x=sl; reason=1
            elif (s==1 and h[k]>=tp) or (s==-1 and l[k]<=tp):
                x=tp; reason=2
            else: continue
            rows.append((i,k,(s*(x-e)-fee)/(risk+fee),reason))
            last=k
            break
        else:
            break
    return rows

def bars(d,m):
    return d.resample(f'{m}min',label='right',closed='left').agg(open=('open','first'),high=('high','max'),low=('low','min'),close=('close','last'),n=('close','count')).query('n==@m')

def atr(b):
    return pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1).rolling(14).mean()

def zones(b):
    a=atr(b); c=b.close; o=b.open; h=b.high; l=b.low
    lo=l.shift().rolling(20).min(); hi=h.shift().rolling(20).max()
    base=(c.shift()-o.shift()).abs()<=.6*a.shift()
    up=base&(c-o>=1.2*a)&(c>h.shift())
    dn=base&(o-c>=1.2*a)&(c<l.shift())
    return {'SNR':(lo,hi),'SND':(l.shift().where(up).ffill(limit=12),h.shift().where(dn).ffill(limit=12)),'RBS':(hi.where(c>hi).ffill(limit=12),hi*np.nan),'SBR':(lo*np.nan,lo.where(c<lo).ffill(limit=12))}

def candidates(b,z,method):
    a=atr(b); o,h,l,c=b.open,b.high,b.low,b.close
    for side,level in zip((1,-1),z[method]):
        # strictly earlier completed source candle
        v=level.reindex(b.index,method='ffill').shift()
        touch=(l<=v+.2*a)&(h>=v-.2*a)
        group=v.ne(v.shift()).cumsum()
        count=touch.groupby(group).cumsum()
        recovery=(side*(c-v)>0)
        wick=(np.minimum(o,c)-l if side==1 else h-np.maximum(o,c))
        rejection=recovery&(side*(c-o)>0)&(wick>=.8*(c-o).abs())
        sweep=recovery&((l<l.shift().rolling(3).min()) if side==1 else (h>h.shift().rolling(3).max()))
        bos=(c>h.shift().rolling(3).max()) if side==1 else (c<l.shift().rolling(3).min())
        recent=(touch&recovery).shift(fill_value=False).rolling(3).max().fillna(0).astype(bool)
        for entry,mask in [('touch',touch&recovery),('rejection',touch&rejection),('sweep',touch&sweep),('bos',recent&bos)]:
            for fresh in (1,2):
                yield side,entry,fresh,mask&(count==fresh),a

def stats(r):
    if len(r)==0:return dict(n=0,exp=0.,pf=0.,wr=0.,net=0.,p=1.,months=0,positive_months=0.)
    x=r.R.to_numpy(); monthly=r.groupby(r.date.dt.to_period('M')).R.sum()
    # monthly block sums; approximate one-sided t test, not a proof of independence
    p=1.
    if len(monthly)>=24 and monthly.std()>0 and monthly.mean()>0:
        p=float(student.sf(monthly.mean()/(monthly.std()/np.sqrt(len(monthly))),len(monthly)-1))
    loss=-x[x<0].sum()
    return dict(n=len(x),exp=x.mean(),pf=x[x>0].sum()/loss if loss else np.inf,wr=(x>0).mean(),net=x.sum(),p=p,months=len(monthly),positive_months=(monthly>0).mean())

def main():
    p=argparse.ArgumentParser();p.add_argument('--data',nargs='+',required=True);p.add_argument('--out',required=True);args=p.parse_args()
    out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    d=load(args.data,out); t=d.index.asi8//60_000_000_000
    o,h,l=[d[x].to_numpy(float) for x in ('open','high','low')]
    b=bars(d,5); a=atr(b); trend=b.close.ewm(span=20).mean()-b.close.ewm(span=50).mean()
    vol=a/a.rolling(100).median(); end=b.index.asi8//60_000_000_000-1
    ix=np.searchsorted(t,end); valid=(ix<len(t))&(t[np.minimum(ix,len(t)-1)]==end)
    results=[]; selected=[]
    for tf in (1,5,15,30,60,240):
      z=zones(bars(d,tf))
      for method in z:
       for side,entry,fresh,mask,a in candidates(b,z,method):
        for regime,volatility in [('all','all'),('trend','all'),('range','all'),('all','low'),('all','high')]:
         m=mask.to_numpy()&valid
         if regime=='trend':m&=(side*trend>a*.2).to_numpy()
         if regime=='range':m&=(trend.abs()<=a*.2).to_numpy()
         if volatility=='low':m&=(vol<.8).to_numpy()
         if volatility=='high':m&=(vol>1.2).to_numpy()
         ids=ix[m]; sides=np.full(len(ids),side)
         for sl,rr,hold in [(sl,rr,hold) for sl in ('fixed','atr','structure') for rr in (2.,3.) for hold in (15,30,0)]:
          dist=(np.full(len(b),2.) if sl=='fixed' else a.to_numpy() if sl=='atr' else ((b.close-b.low if side==1 else b.high-b.close)+.25*a).to_numpy())[m]
          # discovery only; prevent trades crossing period boundaries
          dev_end=np.searchsorted(t,pd.Timestamp('2015-01-01').value//60_000_000_000)
          def ledger(fee,start=0,endidx=len(t)):
            use=(ids>=start)&(ids<endidx-1)
            rows=execute(t[:endidx],o[:endidx],h[:endidx],l[:endidx],ids[use],sides[use],dist[use],rr,fee,hold)
            r=pd.DataFrame(rows,columns=['i','j','R','reason'])
            r['date']=d.index[r.i.astype(int)]
            return r
          r=ledger(.42,0,dev_end); s=stats(r)
          key=dict(tf=tf,method=method,side=side,entry=entry,fresh=fresh,regime=regime,volatility=volatility,sl=sl,rr=rr,hold=hold)
          results.append({**key,**s})
          if s['n']>=300 and s['exp']>0 and s['p']<.05:
            selected.append((len(results)-1,ids.copy(),sides.copy(),dist.copy(),rr,hold))
      print('completed timeframe',tf,flush=True)
    table=pd.DataFrame(results);table['q']=false_discovery_control(table.p.to_numpy(),method='by');table.to_csv(out/'discovery.csv',index=False)
    val=[]
    for i,ids,sides,dist,rr,hold in selected:
      if table.loc[i,'q']>.05:continue
      for y0,y1 in [(2015,2021),(2021,2027)]+[(y,y+1) for y in range(2015,2027)]:
       start=np.searchsorted(t,pd.Timestamp(f'{y0}-01-01').value//60_000_000_000);endidx=np.searchsorted(t,pd.Timestamp(f'{y1}-01-01').value//60_000_000_000)
       use=(ids>=start)&(ids<endidx-1)
       for fee in (.42,.63,.84):
        rows=execute(t[:endidx],o[:endidx],h[:endidx],l[:endidx],ids[use],sides[use],dist[use],rr,fee,hold)
        r=pd.DataFrame(rows,columns=['i','j','R','reason']);r['date']=d.index[r.i.astype(int)]
        val.append(dict(id=i,start=y0,end=y1,fee=fee,**stats(r)))
    pd.DataFrame(val,columns=['id','start','end','fee','n','exp','pf','wr','net','p','months','positive_months']).to_csv(out/'validation.csv',index=False)
    print('hypotheses',len(table),'positive',int((table.exp>0).sum()),'FDR eligible',int(((table.q<=.05)&(table.n>=300)&(table.exp>0)).sum()),'validation rows',len(val))
if __name__=='__main__':main()
