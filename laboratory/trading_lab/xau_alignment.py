"""Align only completed higher timeframe observations."""
import pandas as pd

def align_completed(lower, higher, columns, *, max_age_minutes):
    if max_age_minutes<=0:
        raise ValueError("Invalid maximum age")
    def checked(frame):
        f=frame.copy()
        if any(pd.Timestamp(t).tzinfo is None for t in f.timestamp):
            raise ValueError("Timezone required")
        f["timestamp"]=pd.to_datetime(f.timestamp,utc=True)
        if f.timestamp.isna().any() or f.timestamp.duplicated().any() or not f.timestamp.is_monotonic_increasing:
            raise ValueError("Invalid timestamps")
        return f
    l=checked(lower)[["timestamp"]]
    h=checked(higher)[["timestamp",*columns]].rename(columns={"timestamp":"confirmation_timestamp"})
    return pd.merge_asof(l,h,left_on="timestamp",right_on="confirmation_timestamp",direction="backward",tolerance=pd.Timedelta(minutes=max_age_minutes))
