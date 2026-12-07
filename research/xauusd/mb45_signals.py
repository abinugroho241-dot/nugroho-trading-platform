"""Confirmed-bar MB45 signal state; execution engine must consume pending only on fill."""
import numpy as np
import pandas as pd

def setups(bars):
    c=bars.close.to_numpy(); o=bars.open.to_numpy()
    h=bars.high.to_numpy(); l=bars.low.to_numpy()
    fast=bars.close.ewm(span=20,adjust=False).mean().to_numpy()
    slow=bars.close.ewm(span=50,adjust=False).mean().to_numpy()
    tr=pd.concat([bars.high-bars.low,(bars.high-bars.close.shift()).abs(),(bars.low-bars.close.shift()).abs()],axis=1).max(axis=1)
    out=np.zeros(len(c),dtype=np.int8)
    hi=lo=None; hb=lb=False; armed=0; pull=False
    for i in range(1,len(c)):
        if i>=10:
            k=i-5
            if h[k]>max(h[k-5:k]) and h[k]>=max(h[k+1:i+1]):
                hi=h[k];hb=False
            if l[k]<min(l[k-5:k]) and l[k]<=min(l[k+1:i+1]):
                lo=l[k];lb=False
        if hi is not None and c[i]>hi and not hb:
            hb=True;armed=1;pull=False
        if lo is not None and c[i]<lo and not lb:
            lb=True;armed=-1;pull=False
        if armed==1 and c[i]<fast[i] and c[i-1]>=fast[i-1]:pull=True
        if armed==-1 and c[i]>fast[i] and c[i-1]<=fast[i-1]:pull=True
        if i<13:continue
        if armed==1 and pull and c[i]>slow[i] and fast[i]>slow[i] and c[i]>o[i] and c[i]>fast[i]:
            out[i]=1;armed=0;pull=False
        elif armed==-1 and pull and c[i]<slow[i] and fast[i]<slow[i] and c[i]<o[i] and c[i]<fast[i]:
            out[i]=-1;armed=0;pull=False
    return pd.Series(out,index=bars.index,name="setup")

def entry_allowed(bar_open):
    t=pd.Timestamp(bar_open)
    if t.tzinfo is None:raise ValueError("Timezone-aware timestamp required")
    return t.tz_convert("Asia/Jakarta").hour in (9,14,15)
