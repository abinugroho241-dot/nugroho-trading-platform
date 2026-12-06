"""Align completed bars using bar-close timestamps in UTC.

Both inputs must use the lab's ``bar_close_utc`` timestamp convention. This
function cannot infer whether a provider's timestamp denotes bar open or close;
raw provider timestamps must be normalized before alignment.
"""
import math
from numbers import Real
import pandas as pd

def align_completed(lower, higher, columns, *, max_age_minutes):
    if (isinstance(max_age_minutes, bool) or not isinstance(max_age_minutes, Real)
            or not math.isfinite(max_age_minutes) or max_age_minutes<=0):
        raise ValueError("Invalid maximum age")
    if (not isinstance(columns, (list, tuple)) or not columns
            or any(not isinstance(column, str) for column in columns)
            or len(set(columns)) != len(columns)
            or "timestamp" in columns or "confirmation_timestamp" in columns):
        raise ValueError("Columns must be unique higher-timeframe fields")
    for frame in (lower, higher):
        if frame.columns.duplicated().any():
            raise ValueError("Duplicate column names")
    missing=set(columns)-set(higher.columns)
    if missing:
        raise ValueError(f"Missing higher-timeframe columns: {sorted(missing)}")
    if "confirmation_timestamp" in lower.columns or set(columns)&set(lower.columns):
        raise ValueError("Higher-timeframe fields conflict with lower data columns")
    def checked(frame):
        f=frame.copy()
        if "timestamp" not in f.columns:
            raise ValueError("Timestamp column required")
        if any(pd.Timestamp(t).tzinfo is None for t in f.timestamp):
            raise ValueError("Timezone required")
        f["timestamp"]=pd.to_datetime(f.timestamp,utc=True)
        if f.timestamp.isna().any() or f.timestamp.duplicated().any() or not f.timestamp.is_monotonic_increasing:
            raise ValueError("Invalid timestamps")
        return f
    l=checked(lower)[["timestamp"]]
    h=checked(higher)[["timestamp",*columns]].rename(columns={"timestamp":"confirmation_timestamp"})
    return pd.merge_asof(l,h,left_on="timestamp",right_on="confirmation_timestamp",direction="backward",tolerance=pd.Timedelta(minutes=float(max_age_minutes)))

def confirm_targets(lower, lower_targets, higher, higher_targets, *, max_age_minutes):
    """Keep a lower-timeframe signal only when the last completed higher bar agrees."""
    if (not lower.index.equals(lower_targets.index)
            or not higher.index.equals(higher_targets.index)
            or not lower_targets.isin([-1,0,1]).all()
            or not higher_targets.isin([-1,0,1]).all()):
        raise ValueError("Targets must be aligned ternary signals")
    values=higher[["timestamp"]].copy()
    values["higher_target"]=higher_targets.to_numpy()
    aligned=align_completed(lower,values,["higher_target"],max_age_minutes=max_age_minutes)
    # merge_asof returns rows in lower-timestamp order with a fresh RangeIndex.
    matched = aligned.higher_target.set_axis(lower.index)
    confirmed=lower_targets.where(lower_targets.eq(matched),0)
    return confirmed.astype(int)
