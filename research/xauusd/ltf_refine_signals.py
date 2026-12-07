import pandas as pd
import numpy as np
from htf_sweep_signals import signals

def candidates(aggregate):
    for i,n,k in [(0,5,30),(1,1,15)]:
        b=aggregate(n); h=aggregate(k)
        t=b.index.floor(f"{k}min")-pd.Timedelta(minutes=k)
        hi=pd.Series(h.high.reindex(t).to_numpy(),index=b.index)
        lo=pd.Series(h.low.reindex(t).to_numpy(),index=b.index)
        s=signals(b,h,n,k)
        body=(b.close-b.open).abs()
        tr=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1)
        atr=tr.rolling(14).mean().shift()
        if i: s=s.where(body>=.5*atr,0)
        lower=b[["open","close"]].min(axis=1)-b.low
        upper=b.high-b[["open","close"]].max(axis=1)
        depth=pd.Series(np.where(s==1,(lo-b.low).shift(),(b.high-hi).shift()),index=b.index)
        h1=aggregate(60); ref=b.index.floor("60min")-pd.Timedelta(hours=1)
        trend=np.sign((h1.close-h1.open).reindex(ref).to_numpy())
        other=signals(b,aggregate(15 if k==30 else 30),n,15 if k==30 else 30)
        filters=[((s==1)&(lower.shift()>body.shift()))|((s==-1)&(upper.shift()>body.shift())),depth>=.25*atr.shift(),s==trend,body>=atr,(other==s)&(atr>atr.rolling(100).median().shift())]
        for j,f in enumerate(filters):
            yield f"MTF{40+i+2*j}",s.where(f,0),(9,),"base",b,n
