import pandas as pd
import numpy as np
from mb49_mtf_signals import asian_mss
from as01_refine_signals import range_sweep
from mb49_as_signals import confirm

def candidates(b):
    yield "T00",asian_mss(b),(9,),"base"
    yield "T01",asian_mss(b),(9,),"base"
    signals=[]
    for i,end in enumerate((360,420,480,495,510,525),2):
        s=confirm(b,range_sweep(b,end),1)
        local=b.index.tz_convert("Asia/Jakarta")
        same=local.normalize()==(local-pd.Timedelta(minutes=15)).normalize()
        s=s.where(same,0)
        signals.append(s)
        yield f"T{i:02d}",s,(9,),"base"
    a=pd.concat(signals,axis=1)
    union=pd.Series(np.select([(a==1).any(axis=1)&~(a==-1).any(axis=1),(a==-1).any(axis=1)&~(a==1).any(axis=1)],[1,-1],default=0),index=b.index)
    yield "T08",union,(9,),"base"
