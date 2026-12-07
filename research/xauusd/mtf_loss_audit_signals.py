import pandas as pd
from ltf_confirm_signals import setup,union,candidates as controls
def candidates(aggregate):
    for name,s,h,m,b,n in controls(aggregate):
        if name not in ('MTF52','MTF59'):continue
        yield name,s,h,m,b,n
        t=b.index+pd.Timedelta(minutes=n)
        for k in (15,30,60):
            ref=t.floor(f'{k}min')-pd.Timedelta(minutes=k)
            ht=aggregate(k)
            trend=pd.Series((ht.close-ht.open).reindex(ref).to_numpy(),index=b.index)
            yield f'{name}T{k}',s.where(s*trend>0,0),h,m,b,n
        tr=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1)
        atr=tr.rolling(14).mean().shift()
        med=atr.rolling(100).median().shift()
        yield name+'ATR',s.where(atr>med,0),h,m,b,n
        yield name+'EDGE',s.where((t.minute<15)|(t.minute>=45),0),h,m,b,n
    b=aggregate(1)
    for n,k in [(1,15),(3,15),(5,30)]:
        q=aggregate(n)
        yield f'MTF59SRC{n}',setup(q,aggregate(k),n,k,1,1,n!=5),(9,),'base',q,n
