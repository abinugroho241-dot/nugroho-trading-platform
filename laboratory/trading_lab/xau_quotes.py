"""Strict quote validation and completed UTC bars; no imputation."""
import numpy as np
import pandas as pd

def quote_bars(quotes, minutes=1):
    if minutes not in (1,5,15,60,240):
        raise ValueError("Unsupported timeframe")
    q=quotes.copy()
    if q.empty or any(pd.Timestamp(t).tzinfo is None for t in q.timestamp):
        raise ValueError("Missing timezone or quotes")
    q["timestamp"]=pd.to_datetime(q.timestamp,utc=True)
    if q.timestamp.isna().any() or not q.timestamp.is_monotonic_increasing:
        raise ValueError("Invalid chronology")
    a=q[["bid","ask"]].to_numpy(dtype=float)
    if not np.isfinite(a).all() or (a<=0).any() or (a[:,1]<a[:,0]).any():
        raise ValueError("Invalid bid/ask")
    q["bid"],q["ask"]=a[:,0],a[:,1]
    q["spread"]=q.ask-q.bid
    q=q.set_index("timestamp")
    g=q.resample(f"{minutes}min",closed="left",label="right")
    out=g[["bid","ask"]].ohlc()
    out.columns=["_".join(c) for c in out.columns]
    out["ticks"]=g.bid.count()
    out["spread_max"]=g.spread.max()
    # Last interval is incomplete unless a later quote proves closure.
    return out.loc[(out.ticks>0)&(out.index<=q.index[-1])].reset_index()
