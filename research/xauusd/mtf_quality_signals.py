import pandas as pd
from ltf_confirm_signals import candidates as controls
from mtf_loss_features import feature_table

def mask(f,code):
    wick=(f.wick>=5*f.body)
    depth=f.sweep_depth>=.25*f.atr14
    mss=f.mss_distance<=f.atr14
    return {60:f.wick>=3*f.body,61:wick,62:f.wick>=8*f.body,63:depth,64:mss,65:wick&depth,66:wick&mss,67:wick&(f.atr14<=f.atr14.expanding(min_periods=30).median().shift()),68:depth,69:mss}[code]

def candidates(aggregate):
    for name,s,h,m,b,n in controls(aggregate):
        if name in ('MTF52','MTF59'):
            yield name,s,h,m,b,n
    for name,n,codes in [('MTF52',1,range(60,68)),('MTF59',5,range(68,70))]:
        f=feature_table(aggregate,name)
        f=f[f.source_tf==n].sort_values('signal_close').reset_index(drop=True)
        b=aggregate(n)
        for code in codes:
            q=f[mask(f,code)]
            s=pd.Series(q.side.to_numpy(),index=pd.DatetimeIndex(q.signal_close)-pd.Timedelta(minutes=n))
            assert s.index.is_unique
            yield f'MTF{code}',s.reindex(b.index).fillna(0),(9,),'base',b,n
