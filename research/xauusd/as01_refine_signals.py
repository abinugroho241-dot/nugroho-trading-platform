import pandas as pd
import numpy as np
from mb49_mtf_signals import asian_mss
from mb49_as_signals import sweep,confirm

def range_sweep(b,end):
    h,l,c=b.high,b.low,b.close
    local=b.index.tz_convert("Asia/Jakarta");day=local.normalize()
    minute=local.hour*60+local.minute
    same=pd.Series(day,index=b.index)==pd.Series(day,index=b.index).shift()
    hi=h.where(minute<end).groupby(day).cummax().groupby(day).ffill().shift()
    lo=l.where(minute<end).groupby(day).cummin().groupby(day).ffill().shift()
    a=(l<lo)&(c>lo)&same&(minute>=end)
    z=(h>hi)&(c<hi)&same&(minute>=end)
    return pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
def candidates(b):
    # A-D and H reused from verified AS01, MB50-01..03 and AS14 archives.
    e=confirm(b,range_sweep(b,510),1)
    f=confirm(b,range_sweep(b,525),1)
    yield "AS01-E",e,(9,),"base"
    yield "AS01-F",f,(9,),"base"
    s=sweep(b)
    yield "AS01-G",confirm(b,s,2),(9,),"base"
    body=(b.close-b.open).abs()
    lower=b[["open","close"]].min(axis=1)-b.low
    upper=b.high-b[["open","close"]].max(axis=1)
    reject=s.where(((s==1)&(lower>body))|((s==-1)&(upper>body)),0)
    yield "AS01-I",confirm(b,reject,1),(9,),"base"
    a=pd.concat([asian_mss(b),e,f,*[confirm(b,range_sweep(b,x),1) for x in (360,420,480)]],axis=1)
    union=pd.Series(np.select([(a==1).any(axis=1)&~(a==-1).any(axis=1),(a==-1).any(axis=1)&~(a==1).any(axis=1)],[1,-1],default=0),index=b.index)
    yield "AS01-J",union,(9,),"base"
