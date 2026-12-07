import pandas as pd
import numpy as np
def candidates(b):
    h,l,c,o=b.high,b.low,b.close,b.open
    for n in (4,8,12,20,40):
        hi=h.shift().rolling(n).max();lo=l.shift().rolling(n).min()
        for confirm in (False,True):
            buy=(l<lo)&(c>lo);sell=(h>hi)&(c<hi)
            if confirm:
                buy &= c>o
                sell &= c<o
            yield f"LS{n}_{int(confirm)}",pd.Series(np.select([buy&~sell,sell&~buy],[1,-1],default=0),index=b.index)
