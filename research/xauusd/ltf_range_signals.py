import pandas as pd
import numpy as np
from htf_sweep_signals import signals

def candidates(aggregate):
    for i,n in enumerate((1,3,5)):
        b=aggregate(n)
        a=signals(b,aggregate(30),n,30)
        z=signals(b,aggregate(15),n,15)
        u=a.where(a!=0,z).where(~((a!=0)&(z!=0)&(a!=z)),0)
        tr=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1)
        atr=tr.rolling(14).mean().shift()
        for j,s in enumerate((a,z,u)):
            name=f"MTF{31+j*3+i}"
            yield name,s,(9,),"base",b,n
            yield name+"D",s.where((b.close-b.open).abs()>=.5*atr,0),(9,),"base",b,n
