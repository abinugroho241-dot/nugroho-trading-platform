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
    signals=[(name,s,n) for name,s,h,m,b,n in candidates(aggregate) if name in ('MTF60','MTF65')]
    base=list(signals)
    f=feature_table(aggregate,'MTF52').sort_values('signal_close')
    f=f[f.source_tf==1]
    b=aggregate(1)
    for name,mask in [
        ('MTF70',f.wick>=2*f.body),
        ('MTF71',(f.wick>=3*f.body)&(f.trend_15==f.side)),
        ('MTF72',(f.wick>=5*f.body)&(f.sweep_depth>=.25*f.atr14)&(f.trend_60==f.side)),
        ('MTF73',(f.wick>=3*f.body)&(f.trend_15!=f.side)),
        ('MTF74',(f.wick>=3*f.body)&(f.sweep_depth>=.1*f.atr14))]:
        q=f[mask]
        s=pd.Series(q.side.to_numpy(),index=pd.DatetimeIndex(q.signal_close)-pd.Timedelta(minutes=1))
        assert s.index.is_unique
        signals.append((name,s.reindex(b.index).fillna(0),1))
    for name,s,n in base:
        for side in (1,-1):
            signals.append((name+('_BUY' if side==1 else '_SELL'),s.where(s==side,0),n))
    assert len(signals)==11
    raw=raw[(raw.time>='2021')&(raw.time<'2026')]
    out=Path('mtf_pair_out');out.mkdir(exist_ok=True)
    rows=[]
    for scenario,selected in [(x[0],[x]) for x in signals]+[('pair',base)]:
      for spread,slip in [(.32,.04),(.64,.08)]:
        j,e,c,d=replay(raw,selected,spread,slip)
        key=scenario+'_'+str(spread);j.to_csv(out/f'{key}_journal.csv',index=False)
        e['dd']=100*(1-e.equity/e.equity.cummax().clip(lower=250))
        daily=e.set_index('time').resample('D').last()
        daily.to_csv(out/f'{key}_daily.csv')
        monthly=j.set_index('exit_time').pnl.resample('ME').agg(['sum','count']).reindex(pd.date_range('2021-01-31','2025-12-31',freq='ME',tz='UTC'),fill_value=0)
        assert len(monthly)==60 and monthly['count'].sum()==len(j)
        monthly.to_csv(out/f'{key}_monthly.csv')
        for col in ['equity','dd']:
            ax=daily[col].dropna().plot(title=key+' '+col);ax.figure.savefig(out/f'{key}_{col}.png');plt.close(ax.figure)
        j['year']=pd.to_datetime(j.entry_time,utc=True).dt.year
        j['win']=j.pnl>0
        j.groupby(['year','side','win']).pnl.agg(['count','sum','mean']).to_csv(out/f'{key}_audit.csv')
        loss=-j.pnl[j.pnl<0].sum()
        rows.append(dict(scenario=scenario,spread=spread,trades=len(j),net=j.pnl.sum(),wr=(j.pnl>0).mean(),pf=j.pnl[j.pnl>0].sum()/loss if loss else None,dd=e.dd.max(),conflicts=c,duplicates=d))
    pd.DataFrame(rows).to_csv(out/'summary.csv',index=False)
if __name__=='__main__':main()
