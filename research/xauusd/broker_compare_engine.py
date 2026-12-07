"""Corrected diagnostic execution on BID OHLC; spread and per-fill slippage separate.
Not a historical broker calibration. No live execution.
"""
from decimal import Decimal, ROUND_FLOOR
import math
def lot_size(balance, distance, entry, spread=.32, slip=.04, contract=100, margin_rate=.0005, risk=.005,max_lot=60):
    if not all(math.isfinite(x) and x>0 for x in (balance,distance,entry,contract,margin_rate,risk)): return 0.
    # distance measured from executable entry to stop quote, exit slippage extra.
    cap=min(balance*risk/(contract*(distance+slip)),balance/(entry*contract*margin_rate),max_lot)
    return float((Decimal(str(cap))/Decimal('.01')).to_integral_value(rounding=ROUND_FLOOR)*Decimal('.01'))
def entry_price(bid,side,spread,slip):
    return bid+spread+slip if side==1 else bid-slip
def exit_bar(o,h,l,side,stop,target,spread,slip):
    # BID exits for longs, ASK exits for shorts.
    add=spread if side==-1 else 0
    o,h,l=o+add,h+add,l+add
    if side*(o-stop)<=0:return o-side*slip,'SL_GAP'
    if side*(o-target)>=0:return target,'TP'
    sl=l<=stop if side==1 else h>=stop
    tp=h>=target if side==1 else l<=target
    if sl:return stop-side*slip,'SL'
    if tp:return target,'TP'
    return None,None
def simulate_corrected(raw,atr,sig,rr,spread=.32,slip=.04,initial=250,start='2021',end='2026',contract=100,max_lot=60):
    import pandas as pd
    import numpy as np
    ts=pd.DatetimeIndex(raw.time); o,h,l,c=[raw[k].to_numpy() for k in ['open','high','low','close']]
    bal=initial; last=-1; blocked=0; trades=[]; peak=bal;dd=0.
    end_stamp=pd.Timestamp(end,tz='UTC')
    for t,s in sig[(sig!=0)&(sig.index>=pd.Timestamp(start,tz='UTC'))&(sig.index<end_stamp)].items():
        i=ts.searchsorted(t)
        if i>=len(ts) or ts[i]!=t or i<=last or not 6<=t.hour<18:continue
        a=float(atr.loc[t])
        if not np.isfinite(a) or a<=0:continue
        dist=math.ceil(max(a,spread+2*slip+.01)*100)/100
        entry=entry_price(o[i],s,spread,slip);stop=entry-s*dist;target=entry+s*rr*dist
        lot=lot_size(bal,dist,entry,spread,slip,contract=contract,max_lot=max_lot)
        if lot<.01:blocked+=1;continue
        limit=min(t+pd.Timedelta(minutes=120),t.floor('D')+pd.Timedelta(hours=20),end_stamp)
        end_i=ts.searchsorted(limit)
        if end_i<=i:continue
        for j in range(i,end_i):
            ex,reason=exit_bar(o[j],h[j],l[j],s,stop,target,spread,slip)
            if ex is None and j==end_i-1:ex=c[j]+(spread if s==-1 else 0)-s*slip;reason='TIME'
            if ex is None:
                mark=bal+s*(c[j]+(spread if s==-1 else 0)-s*slip-entry)*contract*lot
                peak=max(peak,mark);dd=max(dd,1-mark/peak);continue
            pnl=s*(ex-entry)*contract*lot;bal+=pnl;last=j;peak=max(peak,bal);dd=max(dd,1-bal/peak)
            trades.append((t,ts[j]+pd.Timedelta(minutes=1),s,lot,pnl,bal,reason));break
    return pd.DataFrame(trades,columns=['entry_time','exit_time','side','lots','pnl','balance','reason']),blocked,100*dd
