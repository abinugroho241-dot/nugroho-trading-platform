"""Diagnostic bid OHLC replay, USD ledger; historical broker costs not calibrated."""
import pandas as pd
from broker_compare_engine import lot_size,entry_price,exit_bar
from mb45_signals import setups,entry_allowed

def replay(raw,bars,minutes,spread=.32,slip=.04,max_age=None,reentry='base',fill_only=False):
    # bars indexed by opening time, signal known only at close.
    sig=setups(bars)
    events={t+pd.Timedelta(minutes=minutes): (int(s),entry_allowed(t)) for t,s in sig.items()}
    event_iter=iter(sorted(events.items()))
    next_event=next(event_iter,None)
    last_exit=None;last_exit_time=None;balance=250.;pending=0;signal_time=None;ages=[];position=None;previous_bar_flat=True;rows=[];marks=[]
    start=pd.Timestamp("2021-01-01",tz="UTC");end=pd.Timestamp("2026-01-01",tz="UTC")
    for r in raw.itertuples(index=False):
        t=pd.Timestamp(r.time)
        if t<start or t>=end:continue
        # Consume completed signals even when the exact next minute is absent.
        while next_event is not None and next_event[0]<=t:
            event_time,(s,allowed)=next_event
            next_event=next(event_iter,None)
            if s:pending=s;signal_time=event_time
        if pending and max_age is not None and t-signal_time>pd.Timedelta(minutes=max_age):pending=0
        if t in events:
            flat=position is None
            fresh=signal_time is not None and last_exit_time is not None and signal_time>last_exit_time
            fast=fresh and (reentry=='both' or (reentry=='TP' and last_exit=='TP') or (reentry=='SL' and last_exit in ('SL','SL_GAP')))
            if flat and (previous_bar_flat or fast) and (fill_only or allowed) and entry_allowed(t) and pending:
                entry=entry_price(r.open,pending,spread,slip)
                lot=lot_size(balance,5,entry,spread,slip,contract=1,max_lot=200)
                if lot>=.01:
                    position=(pending,entry,entry-pending*5,entry+pending*7.5,lot,t)
                    ages.append((t,signal_time,(t-signal_time).total_seconds()/60))
                    pending=0
            previous_bar_flat=flat
        if position is not None:
            side,entry,stop,target,lot,et=position
            ex,reason=exit_bar(r.open,r.high,r.low,side,stop,target,spread,slip)
            if ex is not None:
                last_exit=reason;last_exit_time=t
                pnl=side*(ex-entry)*lot;balance+=pnl
                rows.append((et,t,side,lot,pnl,balance,reason));position=None
        mark=balance
        if position is not None:
            side,entry,stop,target,lot,et=position
            mark+=side*(r.close+(spread if side==-1 else 0)-side*slip-entry)*lot
        marks.append((t,mark))
    if position is not None and marks:
        side,entry,stop,target,lot,et=position
        t,mark=marks[-1]
        pnl=mark-balance;balance=mark
        rows.append((et,t,side,lot,pnl,balance,"END"))
        position=None
    journal=pd.DataFrame(rows,columns=["entry_time","exit_time","side","lots","pnl","balance","reason"])
    journal["signal_age_min"]=[a[2] for a in ages]
    return journal,pd.DataFrame(marks,columns=["time","equity"]),position
