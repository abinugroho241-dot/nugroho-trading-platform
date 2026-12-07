import pandas as pd
import numpy as np
def asian_mss(b):
    h,l,c=b.high,b.low,b.close
    local=b.index.tz_convert("Asia/Jakarta");day=local.normalize()
    same=pd.Series(day,index=b.index)==pd.Series(day,index=b.index).shift()
    ah=h.where(local.hour<9).groupby(day).cummax().groupby(day).ffill().shift()
    al=l.where(local.hour<9).groupby(day).cummin().groupby(day).ffill().shift()
    a=(l<al)&(c>al)&same&(local.hour>=9)
    z=(h>ah)&(c<ah)&same&(local.hour>=9)
    s=pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
    p=s.shift().fillna(0)
    return p.where(((p==1)&(c>h.shift()))|((p==-1)&(c<l.shift())),0)
def confirmed_mtf(low,high,n):
    s=asian_mss(high)
    s.index=s.index+pd.Timedelta(minutes=15)
    # Only completed higher timeframe bars at low timeframe signal close.
    t=low.index+pd.Timedelta(minutes=n)
    q=s.reindex(t,method="ffill",tolerance=pd.Timedelta(minutes=15))
    q.index=low.index
    a=asian_mss(low)
    return a.where(a==q,0)
