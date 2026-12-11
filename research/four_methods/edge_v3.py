import argparse, pathlib, json
import numpy as np
import pandas as pd
from numba import njit
from scipy.stats import norm, false_discovery_control
from edge_v2 import bars, atr, zones, execute
from backtest import load

@njit
def excursions(t,o,h,l,ids,side,horizon):
    out=np.full((len(ids),2),np.nan)
    for n in range(len(ids)):
        j=ids[n]+1;k=j+horizon-1
        if k>=len(t) or t[k]-t[j-1]!=horizon:continue
        hi=np.max(h[j:k+1]);lo=np.min(l[j:k+1])
        out[n,0]=max(0,hi-o[j] if side==1 else o[j]-lo)
        out[n,1]=max(0,o[j]-lo if side==1 else hi-o[j])
    return out

def hac(monthly):
    x=np.asarray(monthly,float);n=len(x)
    if n<36:return 1.
    u=x-x.mean();v=np.dot(u,u)/n
    for lag in range(1,7):
        v+=2*(1-lag/7)*np.dot(u[lag:],u[:-lag])/n
    return float(norm.sf(x.mean()/np.sqrt(v/n))) if v>0 else 1.

def summarize(rows,d,start,end):
    r=pd.DataFrame(rows,columns=['i','j','R','reason'])
    r['month']=d.index[r.i.astype(int)].strftime('%Y-%m')
    months=pd.period_range(start,end,freq='M').astype(str)
    m=r.groupby('month').R.sum().reindex(months,fill_value=0)
    x=r.R;loss=-x[x<0].sum()
    return dict(n=len(x),exp=x.mean() if len(x) else 0.,net=x.sum(),pf=x[x>0].sum()/loss if loss else 0.,wr=(x>0).mean() if len(x) else 0.,tp=(r.reason==2).mean() if len(x) else 0.,sl=(r.reason==1).mean() if len(x) else 0.,positive_months=(m>0).mean(),p=hac(m))

def main():
    p=argparse.ArgumentParser();p.add_argument('--data',nargs='+',required=True);p.add_argument('--out',required=True);args=p.parse_args()
    out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    d=load(args.data,out);t=d.index.asi8//60_000_000_000
    assert np.all(np.diff(t)>0)
    o,h,l=[d[x].to_numpy(float) for x in ('open','high','low')]
    gaps=np.diff(t);pd.Series(gaps[gaps>1]).value_counts().sort_index().rename('count').to_csv(out/'gap_lengths.csv')
    d.groupby(d.index.strftime('%Y-%m-%d')).size().rename('observed_minutes').to_csv(out/'daily_coverage.csv')
    (out/'limitations.json').write_text(json.dumps({'clock':'unverified archive clock; no session claims','coverage':'observed minutes only, no certified calendar','gap_policy':'exit at next observed open; excursions require contiguous horizon','inference':'HAC lag 6 on calendar monthly net R; BY across all configurations; previously examined data'},indent=2))
    b=bars(d,5);a=atr(b);end=b.index.asi8//60_000_000_000-1
    ix=np.searchsorted(t,end);valid=(ix<len(t))&(t[np.minimum(ix,len(t)-1)]==end)
    cutoff=np.searchsorted(t,pd.Timestamp('2015-01-01').value//60_000_000_000)
    valcut=np.searchsorted(t,pd.Timestamp('2021-01-01').value//60_000_000_000)
    event=[];results=[];short=[]
    for tf in (5,15,30,60,240):
      src=bars(d,tf);z=zones(src);strength=((src.close-src.open).abs()/atr(src)).reindex(b.index,method='ffill').shift()
      for method,pair in z.items():
       for side,level in zip((1,-1),pair):
        if not level.notna().any():continue
        v=level.reindex(b.index,method='ffill').shift()
        touch=(b.low<=v+.2*a)&(b.high>=v-.2*a)
        group=v.ne(v.shift()).cumsum()
        count=touch.groupby(group).cumsum()
        distance=side*(b.close-v)/a
        for fresh in (1,2):
         for quality in ('all','displacement_proxy'):
          mask=touch&(count==fresh)&(distance>=0)&(distance<=1)
          if quality!='all':mask&=strength>=1.2
          for entry in ('near','far'):
           m=mask&(distance<=.35 if entry=='near' else distance>.35)
           ids=ix[m.to_numpy()&valid];dev=ids[ids<cutoff-60]
           key=dict(tf=tf,method=method,side=side,fresh=fresh,quality=quality,entry=entry)
           for horizon in (5,15,30,60):
            ex=excursions(t,o,h,l,dev,side,horizon);ok=np.isfinite(ex[:,0]);x=ex[ok]
            event.append(dict(**key,horizon=horizon,events=len(dev),complete=len(x),mfe_median=np.median(x[:,0]) if len(x) else np.nan,mae_median=np.median(x[:,1]) if len(x) else np.nan,mfe_p75=np.quantile(x[:,0],.75) if len(x) else np.nan,mae_p75=np.quantile(x[:,1],.75) if len(x) else np.nan))
           for risk in (1.,2.,4.):
            for rr in (1.,2.,3.):
             for hold in (15,30,60):
              def run(ids,fee,limit):
               return execute(t[:limit],o[:limit],h[:limit],l[:limit],ids,np.full(len(ids),side),np.full(len(ids),risk),rr,fee,hold)
              rows=run(dev,.42,cutoff);s=summarize(rows,d,'2004-06','2014-12')
              results.append(dict(**key,risk=risk,rr=rr,hold=hold,**s))
              if s['n']>=300 and s['exp']>0 and s['p']<.05:short.append((len(results)-1,ids,side,risk,rr,hold))
      print('completed',tf,flush=True)
    tab=pd.DataFrame(results);tab['q']=false_discovery_control(tab.p.to_numpy(),method='by');tab.to_csv(out/'discovery.csv',index=False)
    pd.DataFrame(event).to_csv(out/'excursions.csv',index=False)
    val=[]
    for i,ids,side,risk,rr,hold in short:
     if tab.loc[i,'q']>.05:continue
     for start,limit,first,last in [(cutoff,valcut,'2015-01','2020-12'),(valcut,len(t),'2021-01','2026-11')]:
      use=ids[(ids>=start)&(ids<limit-60)]
      for fee in (.36,.42,.63,.84):
       rows=execute(t[:limit],o[:limit],h[:limit],l[:limit],use,np.full(len(use),side),np.full(len(use),risk),rr,fee,hold)
       val.append(dict(id=i,period=first,fee=fee,**summarize(rows,d,first,last)))
    pd.DataFrame(val,columns=['id','period','fee','n','exp','net','pf','wr','tp','sl','positive_months','p']).to_csv(out/'validation.csv',index=False)
    print('hypotheses',len(tab),'positive',int((tab.exp>0).sum()),'eligible',int(((tab.q<=.05)&(tab.n>=300)&(tab.exp>0)).sum()),'validation rows',len(val),flush=True)
if __name__=='__main__':main()
