import numpy as np
import pandas as pd

def filters(b,s):
    h,l,c,o=b.high,b.low,b.close,b.open
    tr=pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1)
    atr=tr.ewm(alpha=1/14,adjust=False,min_periods=14).mean()
    up=h.diff(); dn=-l.diff()
    p=up.where((up>dn)&(up>0),0).ewm(alpha=1/14,adjust=False,min_periods=14).mean()
    m=dn.where((dn>up)&(dn>0),0).ewm(alpha=1/14,adjust=False,min_periods=14).mean()
    adx=(100*(p-m).abs()/(p+m).replace(0,np.nan)).ewm(alpha=1/14,adjust=False,min_periods=14).mean()
    hi=h.shift().rolling(20).max(); lo=l.shift().rolling(20).min()
    a=atr>atr.shift().rolling(100).median(); d=adx>=25
    directional=lambda buy,sell: ((s==1)&buy)|((s==-1)&sell)
    sweep=directional((l<lo)&(c>lo),(h>hi)&(c<hi))
    sr=directional((l-lo).abs()<=atr,(h-hi).abs()<=atr)
    structure=directional((h>h.shift())&(l>l.shift()),(h<h.shift())&(l<l.shift()))
    demand=directional((c>o)&(l<=lo+atr),(c<o)&(h>=hi-atr))
    rejection=directional((pd.concat([o,c],axis=1).min(axis=1)-l)>(c-o).abs(),(h-pd.concat([o,c],axis=1).max(axis=1))>(c-o).abs())
    retest=directional((c.shift()>hi.shift())&(l<=hi.shift())&(c>hi.shift()),(c.shift()<lo.shift())&(h>=lo.shift())&(c<lo.shift()))
    vol=(atr>=atr.shift().rolling(100).quantile(.25))&(atr<=atr.shift().rolling(100).quantile(.75))
    yield "BASE",s
    for i,mask in enumerate([a,d,a&d,sweep,sr,structure,demand,rejection,retest,vol],1):
        yield f"MB46-{i:02d}",s.where(mask,0)
