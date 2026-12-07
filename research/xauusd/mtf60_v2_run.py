from mb45_variants import *
from mb49_mtf_signals import asian_mss
from mtf_quality_signals import candidates
from mtf_loss_features import feature_table
from ltf_confirm_signals import setup
from functools import lru_cache
from broker_compare_engine import lot_size,entry_price,exit_bar
import matplotlib.pyplot as plt

def replay(raw, signals, spread, slip):
    events={}; pending={}; previous_flat=True
    for name,s,n in signals:
        for t,v in s.items():
            t=t+pd.Timedelta(minutes=n)
            events.setdefault(t,[]).append((name,int(v),n))
    balance=250.; position=None; rows=[]; marks=[]; conflicts=0; duplicates=0
    it=iter(sorted(events.items())); nxt=next(it,None)
    for r in raw.itertuples(index=False):
        t=r.time
        while nxt is not None and nxt[0]<=t:
            stamp,items=nxt
            for name,v,n in items:
                if v: pending[name]=(v,stamp,n)
            nxt=next(it,None)
        pending={name:(v,stamp,n) for name,(v,stamp,n) in pending.items() if t-stamp<=pd.Timedelta(minutes=n)}
        flat=position is None
        eligible={name for name,v,n in events.get(t,[]) if name!='MB49-09' or (t-pd.Timedelta(minutes=n)).tz_convert('Asia/Jakarta').hour==9}
        votes=[(name,v) for name,(v,stamp,n) in pending.items() if name in eligible]
        if flat and previous_flat and votes and t.tz_convert('Asia/Jakarta').hour==9:
            sides={v for _,v in votes}
            if len(sides)>1:
                conflicts+=1
                for name,_ in votes: pending.pop(name,None)
            else:
                duplicates+=len(votes)-1
                side=sides.pop(); entry=entry_price(r.open,side,spread,slip)
                lot=lot_size(balance,5,entry,spread,slip,contract=1,max_lot=200)
                if lot>=.01:
                    assert lot*(5+slip)<=balance*.005+1e-9
                    position=(side,entry,lot,t,'+'.join(sorted(n for n,_ in votes)))
                    for name,_ in votes: pending.pop(name,None)
        if t in events: previous_flat=flat
        mark=balance
        if position:
            side,entry,lot,et,source=position
            ex,reason=exit_bar(r.open,r.high,r.low,side,entry-side*5,entry+side*7.5,spread,slip)
            if ex is not None:
                pnl=side*(ex-entry)*lot;balance+=pnl
                rows.append((et,t,side,lot,pnl,balance,reason,source));position=None;mark=balance
            else: mark=balance+side*(r.close+(spread if side==-1 else 0)-side*slip-entry)*lot
        marks.append((t,mark))
    if position:
        side,entry,lot,et,source=position
        t,mark=marks[-1];rows.append((et,t,side,lot,mark-balance,mark,'END',source))
    j=pd.DataFrame(rows,columns=['entry_time','exit_time','side','lots','pnl','balance','reason','source'])
    e=pd.DataFrame(marks,columns=['time','equity'])
    assert j.entry_time.is_unique
    assert (j.entry_time.iloc[1:].reset_index(drop=True)>j.exit_time.iloc[:-1].reset_index(drop=True)).all()
    return j,e,conflicts,duplicates

def main():
    with urlopen(ARCHIVE_URL,timeout=120) as r: blob=r.read(MAX_ARCHIVE_BYTES+1)
    verify_archive(blob)
    with ZipFile(BytesIO(blob)) as z: raw=read_native_member(z,'m1')
    raw.time=pd.to_datetime(raw.time,utc=True)
    assert raw.time.is_monotonic_increasing and raw.time.is_unique
    @lru_cache(maxsize=8)
    def aggregate(n):
        b=raw.set_index('time').resample(f'{n}min').agg({'open':'first','high':'max','low':'min','close':'last','tick_volume':'count'})
        return b[b.tick_volume==n]
    from ltf_confirm_signals import union
    b=aggregate(1)
    signals=[]
    for k in (15,30,60):
        for ratio in (1,2,3):
            for lag in (1,2):
                name=f'MTF60_K{k}_R{ratio}_L{lag}'
                signals.append((name,setup(b,aggregate(k),1,k,ratio,lag,True),1))
    for ratio in (2,3):
        items=[(setup(aggregate(n),aggregate(k),n,k,ratio,1,True),n) for n,k in [(1,15),(3,15),(5,30)]]
        signals.append((f'MTF60_UNION_R{ratio}',union(b,items),1))
    assert len(signals)==20
    raw=raw[(raw.time>='2021')&(raw.time<'2026')]
    out=Path('mtf60_v2_out');out.mkdir(exist_ok=True)
    rows=[]
    for scenario,selected in [(x[0],[x]) for x in signals]:
      for spread,slip in [(.32,.04),(.64,.08)]:
        j,e,c,d=replay(raw,selected,spread,slip)
        key=scenario+'_'+str(spread);j.to_csv(out/f'{key}_journal.csv',index=False)
        e['dd']=100*(1-e.equity/e.equity.cummax().clip(lower=250))
        daily=e.set_index('time').resample('D').last()
        daily.to_csv(out/f'{key}_daily.csv')
        monthly=j.set_index('exit_time').pnl.resample('ME').agg(['sum','count']).reindex(pd.date_range('2021-01-31','2025-12-31',freq='ME',tz='UTC'),fill_value=0)
        assert len(monthly)==60 and monthly['count'].sum()==len(j)
        entries=j.set_index(pd.to_datetime(j.entry_time,utc=True).dt.tz_convert('Asia/Jakarta')).pnl.resample('ME').count()
        entries.to_csv(out/f'{key}_entries.csv')
        monthly.to_csv(out/f'{key}_monthly.csv')
        for col in ['equity','dd']:
            ax=daily[col].dropna().plot(title=key+' '+col);ax.figure.savefig(out/f'{key}_{col}.png');plt.close(ax.figure)
        j['year']=pd.to_datetime(j.entry_time,utc=True).dt.year
        j['win']=j.pnl>0
        j.groupby(['year','side','win']).pnl.agg(['count','sum','mean']).to_csv(out/f'{key}_audit.csv')
        for period,lo,hi in [('IS',2021,2023),('REUSED_OOS',2024,2025)]:
            q=j[j.year.between(lo,hi)]
            q.to_csv(out/f'{key}_{period}.csv',index=False)
        loss=-j.pnl[j.pnl<0].sum()
        rows.append(dict(scenario=scenario,spread=spread,trades=len(j),net=j.pnl.sum(),wr=(j.pnl>0).mean(),pf=j.pnl[j.pnl>0].sum()/loss if loss else None,dd=e.dd.max(),conflicts=c,duplicates=d))
    pd.DataFrame(rows).to_csv(out/'summary.csv',index=False)
if __name__=='__main__':main()
