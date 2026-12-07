from mtf60_v2_run import *
from ltf_confirm_signals import union
import numpy as np

def variants(aggregate):
    b=aggregate(1)
    items=[]
    for n,k in [(1,15),(3,15),(5,30)]:
        q=aggregate(n)
        s=setup(q,aggregate(k),n,k,3,1,True)
        tr=pd.concat([q.high-q.low,(q.high-q.close.shift()).abs(),(q.low-q.close.shift()).abs()],axis=1).max(axis=1)
        atr=tr.rolling(14).mean().shift()
        p=q.shift()
        ref=q.index.to_series().shift().dt.floor(f'{k}min')-pd.Timedelta(minutes=k)
        h=aggregate(k)
        depth=pd.Series(np.where(s==1,h.low.reindex(ref).to_numpy()-p.low,p.high-h.high.reindex(ref).to_numpy()),index=q.index)
        items.append((s,n,atr,depth,q))
    control=union(b,[(s,n) for s,n,a,d,q in items])
    yield 'CONTROL',control
    for name,fn in [
      ('B_ATR',lambda s,n,a,d,q:a>=a.rolling(200,min_periods=100).median().shift()),
      ('D_DISP',lambda s,n,a,d,q:(q.close-q.open).abs()>=.8*a),
      ('E_DEPTH',lambda s,n,a,d,q:d>=.15*a)]:
        yield name,union(b,[(s.where(fn(s,n,a,d,q),0),n) for s,n,a,d,q in items])
    h=aggregate(60)
    t=(b.index+pd.Timedelta(minutes=1)).floor('60min')-pd.Timedelta(hours=1)
    trend=np.sign((h.close-h.open).reindex(t).to_numpy())
    yield 'C_TREND',control.where(control==trend,0)
    local=b.index.tz_convert('Asia/Jakarta')
    asian=b[(local.hour>=0)&(local.hour<9)].groupby(local[(local.hour>=0)&(local.hour<9)].normalize()).agg({'high':'max','low':'min'})
    lo=asian.low.reindex(local.normalize()).to_numpy()
    hi=asian.high.reindex(local.normalize()).to_numpy()
    # Range is complete only at 09 WIB; all earlier signals explicitly excluded.
    valid=(local.hour==9)&(((control==1)&(b.close<=(lo+hi)/2))|((control==-1)&(b.close>=(lo+hi)/2)))
    yield 'F_ASIAN',control.where(valid,0)
    for n in (1,3,5):
        yield f'G_TF{n}',union(b,[(s,m) for s,m,a,d,q in items if m==n])
    yield 'G_EXPAND',union(b,[(setup(aggregate(n),aggregate(k),n,k,2,1,True),n) for n,k in [(1,15),(3,15),(5,30),(1,30),(1,60)]])

def metrics(j):
    loss=-j.pnl[j.pnl<0].sum()
    return dict(trades=len(j),net=j.pnl.sum(),wr=(j.pnl>0).mean(),pf=j.pnl[j.pnl>0].sum()/loss if loss else np.nan)

def mc(j,seed=60):
    # Block bootstrap per-unit realized P/L; resize lot each trade.
    x=(j.pnl/j.lots).to_numpy()
    if not len(x): return {}
    rng=np.random.default_rng(seed); ends=[]; dds=[]
    for _ in range(1000):
        idx=(rng.integers(0,len(x),size=(len(x)+4)//5)[:,None]+np.arange(5))%len(x)
        bal=peak=250.; dd=0.
        for v in x[idx.ravel()[:len(x)]]:
            lot=np.floor(bal*.005/5.08*100)/100
            bal+=max(0,lot)*v; peak=max(peak,bal); dd=max(dd,1-bal/peak)
        ends.append(bal);dds.append(dd)
    return dict(mc_p05=np.quantile(ends,.05),mc_dd95=np.quantile(dds,.95),mc_loss=np.mean(np.array(ends)<250))

def main():
    with urlopen(ARCHIVE_URL,timeout=120) as r: blob=r.read(MAX_ARCHIVE_BYTES+1)
    verify_archive(blob)
    with ZipFile(BytesIO(blob)) as z: raw=read_native_member(z,'m1')
    raw.time=pd.to_datetime(raw.time,utc=True)
    assert raw.time.is_unique and raw.time.is_monotonic_increasing
    @lru_cache(maxsize=8)
    def aggregate(n):
        b=raw.set_index('time').resample(f'{n}min').agg({'open':'first','high':'max','low':'min','close':'last','tick_volume':'count'})
        return b[b.tick_volume==n]
    signals=list(variants(aggregate))
    b=aggregate(1)
    # Baseline parity: original >=3 vs V2 strict >3.
    f=feature_table(aggregate,'MTF52')
    q=f[f.wick>=3*f.body]
    s=pd.Series(q.side.to_numpy(),index=pd.DatetimeIndex(q.signal_close)-pd.Timedelta(minutes=1))
    signals.extend([('V1',s.reindex(b.index).fillna(0)),('V2_STRICT',setup(b,aggregate(15),1,15,3,1,True))])
    raw=raw[(raw.time>='2021')&(raw.time<'2026')]
    out=Path('mtf60_v3_out');out.mkdir(exist_ok=True)
    rows=[]; folds=[]
    for name,s in signals:
      for spread,slip in [(.32,.04),(.64,.08)]:
        j,e,_,_=replay(raw,[(name,s,1)],spread,slip)
        key=f'{name}_{spread}'
        j['year']=j.entry_time.dt.year;j['win']=j.pnl>0
        j.to_csv(out/f'{key}_journal.csv',index=False)
        j.groupby(['year','side','win']).pnl.agg(['count','sum','mean']).to_csv(out/f'{key}_audit.csv')
        e['dd']=100*(1-e.equity/e.equity.cummax().clip(lower=250))
        e.set_index('time').resample('D').last().to_csv(out/f'{key}_daily.csv')
        j.set_index('exit_time').pnl.resample('ME').agg(['sum','count']).reindex(pd.date_range('2021-01-31','2025-12-31',freq='ME',tz='UTC'),fill_value=0).to_csv(out/f'{key}_monthly.csv')
        rows.append(dict(name=name,spread=spread,dd=e.dd.max(),**metrics(j),**mc(j)))
        # Expanding chronological selection uses only trades closed before test year.
        for year in (2023,2024,2025):
            cut=pd.Timestamp(f'{year}-01-01',tz='UTC')
            train=j[j.exit_time<cut];test=j[(j.entry_time>=cut)&(j.exit_time<pd.Timestamp(f'{year+1}-01-01',tz='UTC'))]
            folds.append(dict(name=name,spread=spread,year=year,train_pf=metrics(train)['pf'],**metrics(test)))
    d=pd.DataFrame(folds)
    d.to_csv(out/'folds.csv',index=False)
    d[d.spread==.32].sort_values('train_pf',ascending=False).groupby('year').head(1).to_csv(out/'walk_forward_selection.csv',index=False)
    pd.DataFrame(rows).to_csv(out/'summary.csv',index=False)
if __name__=='__main__':main()
