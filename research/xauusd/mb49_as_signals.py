import pandas as pd
import numpy as np
from mb49_mtf_signals import asian_mss
def sweep(b,rolling=False):
    h,l,c=b.high,b.low,b.close
    local=b.index.tz_convert("Asia/Jakarta");day=local.normalize()
    same=pd.Series(day,index=b.index)==pd.Series(day,index=b.index).shift()
    hi=h.where(local.hour<9).groupby(day).cummax().groupby(day).ffill().shift()
    lo=l.where(local.hour<9).groupby(day).cummin().groupby(day).ffill().shift()
    if rolling:
        hi=h.shift().rolling(8).max();lo=l.shift().rolling(8).min()
    a=(l<lo)&(c>lo)&same&(local.hour>=9)
    z=(h>hi)&(c<hi)&same&(local.hour>=9)
    return pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
def confirm(b,s,k):
    out=pd.Series(0,index=b.index)
    for lag in range(k,0,-1):
        p=s.shift(lag)
        valid=(b.index-b.index.to_series().shift(lag))==pd.Timedelta(minutes=15*lag)
        out=out.mask(valid&(p==1)&(b.close>b.high.shift(lag)),1)
        out=out.mask(valid&(p==-1)&(b.close<b.low.shift(lag)),-1)
    return out
def candidates(b):
    base=asian_mss(b)
    hours=[(9,), (9,10), (9,10,11), (14,), (15,), (14,15), (19,20,21), (9,14,15), (14,15,19,20,21), (9,10,11,14,15,19,20,21)]
    for i,h in enumerate(hours,1):yield f"AS{i:02d}",base,h,"base"
    s=sweep(b);r=sweep(b,True)
    multi=confirm(b,r,1)
    multi=base.where(base!=0,multi)
    yield "AS11",multi,(9,),"base"
    yield "AS12",base,(9,),"TP"
    yield "AS13",base,(9,),"SL"
    yield "AS14",confirm(b,s,3),(9,),"base"
    combined=confirm(b,s,3)
    combined=combined.where(combined!=0,multi)
    yield "AS15",combined,hours[-1],"both"
