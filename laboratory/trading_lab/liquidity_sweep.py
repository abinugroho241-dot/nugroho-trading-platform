"""LS01 research signals; UTC M5 opening timestamps, completed-bar decisions.
Session definitions are research assumptions, not broker trading hours.
"""
import pandas as pd

def levels(bars, variant):
    idx = bars.index
    if not isinstance(idx, pd.DatetimeIndex) or str(idx.tz) != "UTC" or not idx.is_unique or not idx.is_monotonic_increasing:
        raise ValueError("Require unique sorted UTC timestamps")
    if variant in ("D", "E"):
        rule = "15min" if variant == "D" else "1h"
        agg = bars.resample(rule, label="right", closed="left").agg({"high":"max","low":"min"}).dropna()
        return agg.rolling(8, min_periods=8).agg({"high":"max","low":"min"}).reindex(idx, method="ffill")
    if variant == "A":
        daily = bars.resample("1D", label="right", closed="left").agg({"high":"max","low":"min"}).dropna()
        return daily.reindex(idx, method="ffill")
    if variant not in ("B","C"):
        raise ValueError("Unknown LS01 variant")
    zone = "Asia/Tokyo" if variant == "B" else "Europe/London"
    local = idx.tz_convert(zone)
    start, end = (9,15) if variant == "B" else (8,12)
    selected = bars[(local.hour >= start) & (local.hour < end)]
    day = selected.index.tz_convert(zone).normalize()
    agg = selected.groupby(day).agg({"high":"max","low":"min"})
    # Construct local wall-clock session end, respecting DST.
    agg.index = (agg.index.tz_localize(None) + pd.Timedelta(hours=end)).tz_localize(zone).tz_convert("UTC")
    return agg.reindex(idx, method="ffill")

def signals(bars, variant, *, confirmation_bars=6):
    """Return side and structural stop at signal close; execute next open.
    H1 EMA20/50 filter, M5 prior three-bar structure break, no future pivots.
    """
    if confirmation_bars < 1:
        raise ValueError("confirmation_bars must be positive")
    lv = levels(bars, variant)
    h1 = bars.close.resample("1h", label="right", closed="left").last().dropna()
    trend = (h1.ewm(span=20,min_periods=50,adjust=False).mean()-h1.ewm(span=50,min_periods=50,adjust=False).mean()).reindex(bars.index,method="ffill")
    hi = bars.high.shift().rolling(3).max()
    lo = bars.low.shift().rolling(3).min()
    out = pd.DataFrame({"side":0,"stop":float("nan")},index=bars.index)
    pending = None
    for i,(t,b) in enumerate(bars.iterrows()):
        if pending and i-pending[0]>confirmation_bars:
            pending=None
        if b.low < lv.low.iloc[i] and b.close > lv.low.iloc[i] and trend.iloc[i]>0:
            pending=(i,1,b.low,hi.iloc[i])
        elif b.high > lv.high.iloc[i] and b.close < lv.high.iloc[i] and trend.iloc[i]<0:
            pending=(i,-1,b.high,lo.iloc[i])
        if pending:
            j,side,stop,trigger=pending
            if i>j and ((side==1 and b.low<=stop) or (side==-1 and b.high>=stop)):
                pending=None
            elif i>j and ((side==1 and b.close>trigger and trend.iloc[i]>0) or (side==-1 and b.close<trigger and trend.iloc[i]<0)):
                out.loc[t]=[side,stop]
                pending=None
    return out
