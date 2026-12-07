import pandas as pd
import numpy as np

def setup(b,h,n,k,ratio=1,lag=1,disp=True):
    t=b.index.floor(f"{k}min")-pd.Timedelta(minutes=k)
    hi=h.high.reindex(t).to_numpy(); lo=h.low.reindex(t).to_numpy()
    body=(b.close-b.open).abs()
    lower=b[["open","close"]].min(axis=1)-b.low
    upper=b.high-b[["open","close"]].max(axis=1)
    a=(b.low<lo)&(b.close>lo)
    z=(b.high>hi)&(b.close<hi)
    s=pd.Series(np.select([a&~z&(lower>ratio*body),z&~a&(upper>ratio*body)],[1,-1],default=0),index=b.index)
    tr=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1)
    atr=tr.rolling(14).mean().shift()
    consumed=pd.Series(False,index=b.index)
    votes=[]
    for j in range(1,lag+1):
        p=s.shift(j)
        contiguous=b.index.to_series().diff(j)==pd.Timedelta(minutes=n*j)
        ok=contiguous&(((p==1)&(b.close>b.high.shift(j)))|((p==-1)&(b.close<b.low.shift(j))))
        if disp: ok &= body>=.5*atr
        take=ok & ~consumed.shift(j,fill_value=False)
        votes.append(p.where(take,0).fillna(0))
        consumed |= take.shift(-j,fill_value=False)
    v=pd.concat(votes,axis=1)
    return pd.Series(np.select([(v.max(axis=1)>0)&(v.min(axis=1)>=0),(v.min(axis=1)<0)&(v.max(axis=1)<=0)],[1,-1],default=0),index=b.index)

def union(b,items):
    aligned=[]
    for s,n in items:
        q=s.copy(); q.index+=pd.Timedelta(minutes=n-1)
        aligned.append(q.reindex(b.index).fillna(0))
    a=pd.concat(aligned,axis=1)
    return pd.Series(np.select([(a.max(axis=1)>0)&(a.min(axis=1)>=0),(a.min(axis=1)<0)&(a.max(axis=1)<=0)],[1,-1],default=0),index=b.index)

def candidates(aggregate):
    for name,n,k,ratio,lag,disp in [(50,1,15,.5,1,True),(51,1,15,1.5,1,True),(52,1,15,2,1,True),(53,3,15,1,1,True),(54,3,30,1,1,False),(55,1,15,1,2,True),(56,1,15,1,3,True),(57,5,30,1,2,False),(58,5,30,1,3,False)]:
        b=aggregate(n)
        yield f"MTF{name}",setup(b,aggregate(k),n,k,ratio,lag,disp),(9,),"base",b,n
    b=aggregate(1)
    items=[(setup(aggregate(n),aggregate(k),n,k,1,1,n!=5),n) for n,k in [(1,15),(3,15),(5,30)]]
    yield "MTF59",union(b,items),(9,),"base",b,1
