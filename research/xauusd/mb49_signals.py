import pandas as pd
import numpy as np
from mb48_signals import candidates as prior
def candidates(b):
    h,l,c,o=b.high,b.low,b.close,b.open
    def sweep(n):
        hi=h.shift().rolling(n).max();lo=l.shift().rolling(n).min()
        a=(l<lo)&(c>lo);z=(h>hi)&(c<hi)
        return pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
    def mss(s):
        p=s.shift().fillna(0)
        return p.where(((p==1)&(c>h.shift()))|((p==-1)&(c<l.shift())),0)
    old=dict(prior(b))
    yield "MSS40",old["MB48-04"]
    for i,n in enumerate((4,8,12,20,30),1):
        yield f"MB49-{i:02d}",mss(sweep(n))
    s=mss(sweep(8))
    tr=pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1)
    atr=tr.shift().rolling(14).mean()
    yield "MB49-06",s.where((c-o)*s>atr*.5,0)
    p=s.shift().fillna(0)
    yield "MB49-07",p.where(((p==1)&(l>h.shift(2)))|((p==-1)&(h<l.shift(2))),0)
    x=c.resample("4h",label="right",closed="left").last().dropna()
    trend=(x.ewm(span=20,adjust=False).mean()-x.ewm(span=50,adjust=False).mean()).reindex(b.index,method="ffill")
    yield "MB49-08",s.where(s*trend>0,0)
    yield "MB49-09",mss(old["MB48-09"])
    yield "MB49-10",mss(old["MB48-10"])
    yield "DISP48",old["MB48-05"]
