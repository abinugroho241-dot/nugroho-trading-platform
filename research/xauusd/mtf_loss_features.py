import pandas as pd
import numpy as np
from ltf_confirm_signals import setup

def feature_table(aggregate,name):
    frames=[]
    for n,k in ([(1,15)] if name=='MTF52' else [(1,15),(3,15),(5,30)]):
        b=aggregate(n); h=aggregate(k)
        s=setup(b,h,n,k,2 if name=='MTF52' else 1,1,n!=5)
        p=b.shift()
        ref=p.index.to_series().shift().dt.floor(f'{k}min')-pd.Timedelta(minutes=k)
        hi=h.high.reindex(ref).to_numpy();lo=h.low.reindex(ref).to_numpy()
        body=(p.close-p.open).abs()
        wick=pd.Series(np.where(s==1,p[['open','close']].min(axis=1)-p.low,p.high-p[['open','close']].max(axis=1)),index=b.index)
        tr=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1)
        f=pd.DataFrame(dict(side=s,source_tf=n,range_tf=k,sweep_time=b.index.to_series().shift(),wick=wick,body=body,wick_ratio=wick/body.replace(0,np.nan),atr14=tr.rolling(14).mean().shift(),sweep_depth=np.where(s==1,lo-p.low,p.high-hi),mss_distance=np.where(s==1,b.close-p.high,p.low-b.close)))
        f=f[s!=0].copy()
        f['signal_close']=f.index+pd.Timedelta(minutes=n)
        for m in (15,30,60):
            q=aggregate(m); t=f.signal_close.dt.floor(f'{m}min')-pd.Timedelta(minutes=m)
            f[f'trend_{m}']=np.sign((q.close-q.open).reindex(t).to_numpy())
        frames.append(f.reset_index(drop=True))
    return pd.concat(frames,ignore_index=True)

def enrich(j,features,n):
    j=j.copy()
    j['signal_close']=pd.to_datetime(j.entry_time,utc=True)-pd.to_timedelta(j.signal_age_min,unit='min')
    assert not j.duplicated(['entry_time']).any()
    j['trade_id']=np.arange(len(j))
    result=j.merge(features,on=['signal_close','side'],how='left',validate='one_to_many')
    assert result.source_tf.notna().all(), 'unmatched signal provenance'
    assert (result.sweep_time<result.signal_close).all()
    assert (result.signal_close<=pd.to_datetime(result.entry_time,utc=True)).all()
    assert not result.duplicated(['trade_id','source_tf']).any()
    result['source_count']=result.groupby('trade_id').source_tf.transform('size')
    result['allocated_pnl']=result.pnl/result.source_count
    assert np.isclose(result.allocated_pnl.sum(),j.pnl.sum())
    return result
