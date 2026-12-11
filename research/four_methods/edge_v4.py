import argparse,pathlib,json
import numpy as np
import pandas as pd
from scipy.stats import false_discovery_control
from edge_v2 import bars,atr
from backtest import load

def block_p(x,seed=42,B=19999,block=6):
    x=np.asarray(x,float);n=len(x)
    if n<36 or x.mean()<=0:return 1.
    rng=np.random.default_rng(seed)
    starts=rng.integers(0,n,(B,(n+block-1)//block))
    idx=(starts[:,:,None]+np.arange(block))%n
    null=(x-x.mean())[idx.reshape(B,-1)[:,:n]].mean(axis=1)
    return (1+np.count_nonzero(null>=x.mean()))/(B+1)

def forward(t,o,ids,horizon):
    j=ids+1;k=j+horizon
    ok=k<len(t)
    j=j[ok];k=k[ok];ids=ids[ok]
    ok=t[k]-t[ids]==horizon+1
    return ids[ok],o[k[ok]]-o[j[ok]]

def signals(b,tf):
    c=b.close;o=b.open;h=b.high;l=b.low;a=atr(b)
    contiguous=b.index.to_series().diff().eq(pd.Timedelta(minutes=tf)).rolling(50).sum().eq(50)
    r=c-c.shift(3);hi=h.shift().rolling(20).max();lo=l.shift().rolling(20).min()
    trend=c.ewm(span=20).mean()-c.ewm(span=50).mean()
    for name,buy,sell in [
      ('momentum',r>a,r<-a),
      ('mean_reversion',r<-a,r>a),
      ('volatility_expansion',(h-l>1.5*a.shift())&(c>o),(h-l>1.5*a.shift())&(c<o)),
      ('liquidity_sweep',(l<lo)&(c>lo),(h>hi)&(c<hi)),
      ('breakout',c>hi,c<lo),
      ('trend_continuation',(trend>a*.2)&(c>o)&(l<=c.shift()),(trend<-a*.2)&(c<o)&(h>=c.shift()))]:
      yield name,np.where(contiguous&buy&~sell,1,np.where(contiguous&sell&~buy,-1,0))

def evaluate(ids,gross,side,t,d,first,last,fee,seed):
    # nonoverlap is enforced upstream; paired random direction at identical times
    net=gross-fee
    months=pd.period_range(first,last,freq='M').astype(str)
    m=pd.Series(net,index=d.index[ids].strftime('%Y-%m')).groupby(level=0).sum().reindex(months,fill_value=0)
    rng=np.random.default_rng(seed)
    random_gross=gross*side*rng.choice(np.array([-1,1]),len(ids))
    paired=gross-random_gross
    pm=pd.Series(paired,index=d.index[ids].strftime('%Y-%m')).groupby(level=0).sum().reindex(months,fill_value=0)
    loss=-net[net<0].sum()
    return dict(n=len(net),gross=gross.mean() if len(net) else 0.,net=net.mean() if len(net) else 0.,pf=net[net>0].sum()/loss if loss else 0.,wr=(net>0).mean() if len(net) else 0.,positive_months=(m>0).mean(),random_net=random_gross.mean()-fee if len(net) else 0.,p=block_p(m,seed),paired_p=block_p(pm,seed))

def main():
    p=argparse.ArgumentParser();p.add_argument('--data',nargs='+',required=True);p.add_argument('--out',required=True);args=p.parse_args()
    out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    d=load(args.data,out);t=d.index.asi8//60_000_000_000;o=d.open.to_numpy(float)
    assert np.all(np.diff(t)>0)
    gaps=np.diff(t);pd.Series(gaps[gaps>1]).value_counts().sort_index().to_csv(out/'gap_lengths.csv')
    d.groupby(d.index.strftime('%Y-%m-%d')).size().to_csv(out/'daily_coverage.csv')
    (out/'audit_limits.json').write_text(json.dumps({'clock':'unverified archive clock; no session filters','calendar':'not certified','gap':'exclude events lacking contiguous future; selection bias possible','validation':'historical reuse; not pristine holdout','bootstrap':'centered circular monthly blocks length 6; 19999 draws','random':'one seeded paired random direction at same timestamps'},indent=2))
    rows=[];cache=[]
    for tf in (1,5,15,30,60):
      b=bars(d,tf);end=b.index.asi8//60_000_000_000-1;ix=np.searchsorted(t,end)
      valid=(ix<len(t))&(t[np.minimum(ix,len(t)-1)]==end)
      for method,s in signals(b,tf):
       for direction in (0,1,-1):
        mask=valid&(s!=0)&((s==direction) if direction else True)
        ids0=ix[mask];s0=s[mask]
        for horizon in (5,15,30,60,120):
         ids,delta=forward(t,o,ids0,horizon)
         side=s0[np.searchsorted(ids0,ids)]
         keep=[];last=-1
         for i,j in enumerate(ids):
          if j>last:keep.append(i);last=j+horizon+1
         ids=ids[keep];side=side[keep];gross=delta[keep]*side
         cutoff=np.searchsorted(t,pd.Timestamp('2015-01-01').value//60_000_000_000)
         m=ids<cutoff-horizon-1
         key=dict(tf=tf,method=method,direction=direction,horizon=horizon)
         st=evaluate(ids[m],gross[m],side[m],t,d,'2004-06','2014-12',.42,42)
         rows.append(dict(**key,**st));cache.append((ids,gross,side,horizon))
      print('completed',tf,flush=True)
    tab=pd.DataFrame(rows);tab['q']=false_discovery_control(np.maximum(tab.p,tab.paired_p),method='by');tab.to_csv(out/'discovery.csv',index=False)
    val=[]
    for i,(ids,gross,side,horizon) in enumerate(cache):
     if not(tab.loc[i,'q']<=.05 and tab.loc[i,'n']>=300 and tab.loc[i,'net']>0):continue
     for y0,y1 in [(2015,2021),(2021,2027)]+[(y,y+1) for y in range(2015,2027)]:
      start=np.searchsorted(t,pd.Timestamp(f'{y0}-01-01').value//60_000_000_000);stop=np.searchsorted(t,pd.Timestamp(f'{y1}-01-01').value//60_000_000_000)
      m=(ids>=start)&(ids<stop-horizon-1)
      for fee in (0.,.36,.42,.63,.84):
       val.append(dict(id=i,start=y0,end=y1,fee=fee,**evaluate(ids[m],gross[m],side[m],t,d,f'{y0}-01',min(f'{y1-1}-12','2026-11'),fee,42)))
    pd.DataFrame(val,columns=['id','start','end','fee','n','gross','net','pf','wr','positive_months','random_net','p','paired_p']).to_csv(out/'validation.csv',index=False)
    print('hypotheses',len(tab),'gross_positive',int((tab.gross>0).sum()),'net_positive',int((tab.net>0).sum()),'eligible',int(((tab.q<=.05)&(tab.n>=300)&(tab.net>0)).sum()),'validation_rows',len(val),flush=True)
if __name__=='__main__':main()
