import pandas as pd
import numpy as np
from mb49_signals import candidates as prior
def candidates(b):
    h,l,c,o=b.high,b.low,b.close,b.open
    local=b.index.tz_convert("Asia/Jakarta");day=local.normalize()
    same=pd.Series(day,index=b.index)==pd.Series(day,index=b.index).shift()
    def sweep(hi,lo):
        a=(l<lo)&(c>lo);z=(h>hi)&(c<hi)
        return pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
    def mss(s):
        p=s.shift().fillna(0)
        return p.where(((p==1)&(c>h.shift()))|((p==-1)&(c<l.shift())),0)
    def asian(end):
        hi=h.where(local.hour<end).groupby(day).cummax().groupby(day).ffill().shift()
        lo=l.where(local.hour<end).groupby(day).cummin().groupby(day).ffill().shift()
        return sweep(hi,lo).where(same&(local.hour>=end),0)
    old=dict(prior(b))
    yield "ASIAN49",old["MB49-09"]
    for i,end in enumerate((6,7,8),1):
        yield f"MB50-{i:02d}",mss(asian(end))
    roll=[]
    for i,n in enumerate((4,8,12),4):
        s=sweep(h.shift().rolling(n).max(),l.shift().rolling(n).min())
        roll.append(s)
        yield f"MB50-{i:02d}",mss(s)
    s=mss(asian(8))
    tr=pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1)
    atr=tr.shift().rolling(14).mean()
    yield "MB50-07",s.where((c-o)*s>atr*.5,0)
    yield "MB50-08",s.where(atr>atr.shift().rolling(100).median(),0)
    yield "MB50-09-BUY",s.where(s==1,0)
    yield "MB50-09-SELL",s.where(s==-1,0)
    a=pd.concat([asian(6),asian(7),asian(8),*roll],axis=1)
    combined=pd.Series(np.select([(a==1).any(axis=1)&~(a==-1).any(axis=1),(a==-1).any(axis=1)&~(a==1).any(axis=1)],[1,-1],default=0),index=b.index)
    yield "MB50-10",mss(combined)
