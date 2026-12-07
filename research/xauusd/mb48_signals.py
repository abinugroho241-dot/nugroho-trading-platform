import pandas as pd
import numpy as np
def candidates(b):
    h,l,c,o=b.high,b.low,b.close,b.open
    hi=h.shift().rolling(40).max();lo=l.shift().rolling(40).min()
    def side(a,z):return pd.Series(np.select([a&~z,z&~a],[1,-1],default=0),index=b.index)
    s=side((l<lo)&(c>lo),(h>hi)&(c<hi))
    yield "SWEEP",s
    yield "MB48-01",-s
    for i,n in [(2,4),(3,16)]:
        x=c.resample(f"{n*15}min",label="right",closed="left").last().dropna()
        trend=(x.ewm(span=20,adjust=False).mean()-x.ewm(span=50,adjust=False).mean()).reindex(b.index,method="ffill")
        yield f"MB48-{i:02d}",s.where(s*trend>0,0)
    tr=pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1)
    atr=tr.shift().rolling(14).mean()
    yield "MB48-04",s.shift().fillna(0).where(((s.shift()==1)&(c>h.shift()))|((s.shift()==-1)&(c<l.shift())),0)
    yield "MB48-05",s.where((c-o)*s>atr*.5,0)
    yield "MB48-06",s.shift(2).fillna(0).where(((s.shift(2)==1)&(l>h.shift(2)))|((s.shift(2)==-1)&(h<l.shift(2))),0)
    yield "MB48-07",s.where(((s==1)&(lo-l>atr*.2))|((s==-1)&(h-hi>atr*.2)),0)
    yield "MB48-08",s.where(((s==1)&(pd.concat([o,c],axis=1).min(axis=1)-l>(c-o).abs()))|((s==-1)&(h-pd.concat([o,c],axis=1).max(axis=1)>(c-o).abs())),0)
    local=b.index.tz_convert("Asia/Jakarta");day=local.normalize()
    ah=h.where(local.hour<9).groupby(day).cummax().groupby(day).ffill().shift()
    al=l.where(local.hour<9).groupby(day).cummin().groupby(day).ffill().shift()
    same=pd.Series(day,index=b.index)==pd.Series(day,index=b.index).shift()
    yield "MB48-09",side((l<al)&(c>al)&same&(local.hour>=9),(h>ah)&(c<ah)&same&(local.hour>=9))
    ph=h.groupby(day).max().shift().reindex(day).to_numpy();pl=l.groupby(day).min().shift().reindex(day).to_numpy()
    yield "MB48-10",side((l<pl)&(c>pl),(h>ph)&(c<ph))
