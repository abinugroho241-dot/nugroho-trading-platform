import pandas as pd
import numpy as np
from htf_sweep_signals import signals

def sweep_confirm(b,hi,lo,n):
    a=(b.low<lo)&(b.close>lo); z=(b.high>hi)&(b.close<hi)
    s=pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
    p=s.shift()
    return p.where((b.index.to_series().diff()==pd.Timedelta(minutes=n))&(((p==1)&(b.close>b.high.shift()))|((p==-1)&(b.close<b.low.shift()))),0).fillna(0).astype(int)

def candidates(aggregate):
    h4=aggregate(240); h1=aggregate(60)
    for n in (5,1):
        b=aggregate(n); base=signals(b,h1,n,60)
        t=b.index.floor("240min")-pd.Timedelta(hours=4)
        trend=np.sign((h4.close-h4.open).reindex(t).to_numpy())
        tr=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1)
        atr=tr.rolling(14).mean().shift()
        body=(b.close-b.open).abs()
        lower=b[["open","close"]].min(axis=1)-b.low
        upper=b.high-b[["open","close"]].max(axis=1)
        i=0 if n==5 else 1
        for k,s in [(12,base.where(base==trend,0)),(14,base.where(body>=.5*atr,0)),(16,base.where(((base==1)&(lower.shift()>body.shift()))|((base==-1)&(upper.shift()>body.shift())),0)),(18,base.where(atr>atr.rolling(100).median().shift(),0))]:
            yield f"MTF{k+i:02d}",s,(9,),"base",b,n
        if n==5:
            # WIB 04:00–08:00 = UTC 21:00–01:00, full four-hour range.
            fixed=aggregate(240,offset="1h")
            day=b.index.tz_convert("Asia/Jakarta").normalize().tz_convert("UTC")
            ref=day+pd.Timedelta(hours=4)
            s=sweep_confirm(b,fixed.high.reindex(ref).to_numpy(),fixed.low.reindex(ref).to_numpy(),n)
            local=b.index.tz_convert("Asia/Jakarta")
            s=s.where(local.hour>=8,0)
            yield "MTF11",s,(9,),"base",b,n
            corrected=aggregate(240,offset="3h")
            yield "MTF10",signals_offset(b,corrected,n,240,3),(9,),"base",b,n
            m1=aggregate(1); q=signals(m1,h1,1,60)
            p=base.copy();p.index+=pd.Timedelta(minutes=5)
            confirmed=p.reindex(m1.index+pd.Timedelta(minutes=1),method="ffill",tolerance=pd.Timedelta(minutes=5)).to_numpy()
            yield "MTF20",q.where(q==confirmed,0),(9,),"base",m1,1

def signals_offset(b,h,n,k,offset):
    d=pd.Timedelta(hours=offset)
    t=(b.index-d).floor(f"{k}min")+d-pd.Timedelta(minutes=k)
    return sweep_confirm(b,h.high.reindex(t).to_numpy(),h.low.reindex(t).to_numpy(),n)
