import pandas as pd
import numpy as np

def signals(b,htf,n,k):
    # UTC aligned HTF; only complete immediately preceding candle is eligible.
    t=b.index.floor(f"{k}min")-pd.Timedelta(minutes=k)
    hi=htf.high.reindex(t).to_numpy()
    lo=htf.low.reindex(t).to_numpy()
    a=(b.low<lo)&(b.close>lo)
    z=(b.high>hi)&(b.close<hi)
    s=pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
    p=s.shift()
    contiguous=b.index.to_series().diff()==pd.Timedelta(minutes=n)
    return p.where(contiguous&(((p==1)&(b.close>b.high.shift()))|((p==-1)&(b.close<b.low.shift()))),0).fillna(0).astype(int)

def candidates(aggregate):
    for i,n in enumerate((15,5,1)):
        b=aggregate(n)
        a=signals(b,aggregate(240),n,240)
        z=signals(b,aggregate(60),n,60)
        # union, cancel conflicting signals, one signal per bar
        u=a.where(a!=0,z).where(~((a!=0)&(z!=0)&(a!=z)),0)
        for j,s in enumerate((a,z,u)):
            yield f"MTF{j*3+i+1:02d}",s,(9,),"base",b,n
