import argparse,pathlib,json
import numpy as np
import pandas as pd
from numba import njit
from scipy.stats import false_discovery_control
from edge_v2 import bars,atr
from edge_v5 import signals,stats,clock_audit
from backtest import load

@njit
def simulate(t,o,h,l,ids,side,risk,rr,fee,hold):
    rows=[];last=-1
    for n in range(len(ids)):
        i=ids[n]+1
        if i<=last or i>=len(t) or t[i]-t[i-1]!=1:continue
        s=side[n];e=o[i];sl=e-s*risk;tp=e+s*(rr*(risk+fee)+fee)
        for k in range(i,len(t)):
            if k>i and t[k]-t[k-1]!=1:
                x=o[k];reason=3
            elif t[k]-t[i]>=hold:
                x=o[k];reason=4
            elif s*(o[k]-sl)<=0:
                x=o[k];reason=1
            elif (s==1 and l[k]<=sl) or (s==-1 and h[k]>=sl):
                x=sl;reason=1
            elif (s==1 and h[k]>=tp) or (s==-1 and l[k]<=tp):
                x=tp;reason=2
            else:continue
            rows.append((i,k,s,e,x,s*(x-e),reason,t[k]-t[i]))
            last=k;break
        else:break
    return rows

def align(src,values,target,minutes):
    x=pd.Series(values,index=src.index)
    return x.reindex(target,method='ffill',tolerance=pd.Timedelta(minutes=minutes)).fillna(0).to_numpy()

def structure(b):
    return np.sign(b.close.rolling(10).mean()-b.close.rolling(30).mean()).fillna(0).to_numpy()

def main():
    p=argparse.ArgumentParser();p.add_argument('--data',nargs='+',required=True);p.add_argument('--reference',required=True);p.add_argument('--out',required=True);args=p.parse_args()
    out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    d=load(args.data,out);t=d.index.asi8//60_000_000_000;o,h,l=[d[k].to_numpy(float) for k in ('open','high','low')]
    ref=pd.read_csv(args.reference);ref.index=pd.to_datetime(ref.time,utc=True)
    clock_audit(d,ref).to_csv(out/'clock_monthly.csv',index=False)
    # Daily relative shift audit; no unsupported clock correction.
    a=bars(d,60);a.index-=pd.Timedelta(hours=1)
    clock=[]
    for shift in range(-4,5):
        x=a.close.copy();x.index+=pd.Timedelta(hours=shift)
        z=pd.concat([x.rename('a'),ref.close.rename('b')],axis=1).dropna()
        err=(z.a-z.b).abs()
        for day,g in err.groupby(err.index.strftime('%Y-%m-%d')):
            clock.append(dict(day=day,shift=shift,n=len(g),median_error=g.median()))
    pd.DataFrame(clock).to_csv(out/'clock_daily.csv',index=False)
    bs={tf:bars(d,tf) for tf in (5,15,30,60,240)}
    h4=bs[240];filters={k:v for k,v in signals(h4,240) if k in ('breakout','momentum','volatility_expansion')}
    rows=[];monthly=[];val=[];cache=[]
    cut=np.searchsorted(t,pd.Timestamp('2015-01-01').value//60_000_000_000)
    cut2=np.searchsorted(t,pd.Timestamp('2021-01-01').value//60_000_000_000)
    months=pd.period_range('2004-06','2014-12',freq='M').astype(str)
    def run(ids,s,risk,rr,fee,hold,start,stop):
        m=(ids>=start)&(ids<stop-1)
        raw=simulate(t[:stop],o[:stop],h[:stop],l[:stop],ids[m],s[m],risk,rr,fee,hold)
        g=pd.DataFrame(raw,columns=['i','j','side','entry_price','exit_price','gross','reason','duration'])
        g['entry']=d.index[g.i.astype(int)];g['exit']=d.index[g.j.astype(int)];g['month']=g.entry.dt.strftime('%Y-%m')
        g['net']=g.gross-fee
        return g
    for tf in (5,15):
      b=bs[tf];end=b.index.asi8//60_000_000_000-1;ix=np.searchsorted(t,end)
      valid=(ix<len(t))&(t[np.minimum(ix,len(t)-1)]==end)
      st30=align(bs[30],structure(bs[30]),b.index,30);st60=align(bs[60],structure(bs[60]),b.index,60)
      hf={k:align(h4,v,b.index,240) for k,v in filters.items()}
      for setup,s in signals(b,tf):
       if setup not in ('momentum','mean_reversion','liquidity_sweep','breakout'):continue
       for mode in ('none','structure','breakout','momentum','volatility_expansion'):
        mask=valid&(s!=0)
        if mode!='none':mask&=(st30==s)&(st60==s)
        if mode in hf:mask&=hf[mode]==s
        ids=ix[mask];side=s[mask]
        for risk in (1.,2.,4.):
         for rr in (1.,2.,3.):
          for hold in (15,30):
           idx=len(rows);g=run(ids,side,risk,rr,.42,hold,0,cut)
           st,m=stats(g,months,.42)
           rows.append(dict(id=idx,tf=tf,setup=setup,mode=mode,risk=risk,rr=rr,hold=hold,**st,per_day=len(g)/((pd.Timestamp('2015-01-01')-pd.Timestamp('2004-06-11')).days),gap_exits=int((g.reason==3).sum()),over_hold=int((g.duration>hold).sum()),avg_duration=g.duration.mean(),tp=int((g.reason==2).sum()),sl=int((g.reason==1).sum())))
           monthly.extend(dict(id=idx,month=a,net=v) for a,v in m.items())
           if len(g)>=300 and st['net']>0:cache.append((idx,ids,side,risk,rr,hold))
           # All development trades, including rejected configurations.
           g.to_csv(out/'ledger.csv.gz',mode='a',header=idx==0,index=False,compression='gzip',columns=['i','j','side','entry_price','exit_price','gross','reason','duration','entry','exit','month','net']) if False else None
           if idx==0:pass
           g.assign(id=idx).to_csv(out/'ledger.csv.gz',mode='a',header=idx==0,index=False,compression='gzip')
      print('completed',tf,flush=True)
    tab=pd.DataFrame(rows);tab['q']=false_discovery_control(tab.p.to_numpy(),method='by')
    tab.to_csv(out/'discovery.csv',index=False);pd.DataFrame(monthly).to_csv(out/'monthly.csv',index=False)
    for idx,ids,s,risk,rr,hold in cache:
      if tab.loc[idx,'q']>.05:continue
      for start,stop,first,last in [(cut,cut2,'2015-01','2020-12'),(cut2,len(t),'2021-01','2026-11')]:
       for fee in (.36,.42,.63,.84):
        g=run(ids,s,risk,rr,fee,hold,start,stop);st,_=stats(g,pd.period_range(first,last,freq='M').astype(str),fee)
        val.append(dict(id=idx,period=first,fee=fee,**st))
        g.assign(id=idx,fee=fee,period=first).to_csv(out/f'oos_{idx}_{first}_{fee}.csv.gz',index=False,compression='gzip')
    pd.DataFrame(val,columns=['id','period','fee','n','gross','net','pf','wr','positive_months','p','random_mean','random_max']).to_csv(out/'validation.csv',index=False)
    (out/'limitations.json').write_text(json.dumps(dict(clock='relative daily audit only; no certified UTC correction',gap='exit at first observed open; duration breach recorded',cost='assumed round trip; not broker verified',random='inherited sign flip of realized gross is descriptive only, not executable random SL TP baseline',validation='historically reused periods; no true fresh holdout',censor='unclosed end-of-split trade omitted',structure='rolling mean proxy, not swing BOS',frequency='calendar days',comparison='matched parameter grid; not paired causal filter test'),indent=2))
    print('hypotheses',len(tab),'active',int((tab.n>0).sum()),'positive',int((tab.net>0).sum()),'eligible',int(((tab.q<=.05)&(tab.n>=300)&(tab.net>0)).sum()),'validation',len(val),flush=True)
if __name__=='__main__':main()
