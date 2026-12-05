"""HTF Sweep Retest V1.8: preregistered volatility-normalized sweep validation."""
import glob, json, pathlib
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

OUT=pathlib.Path('/tmp/htf-sweep'); OUT.mkdir(exist_ok=True)
def bars(d,n):
    b=d.resample(f'{n}min',label='right',closed='left').agg(open=('open','first'),high=('high','max'),low=('low','min'),close=('close','last'),count=('close','count'))
    # D1 uses 20-hour minimum to accommodate OTC session breaks; intraday remains strict.
    b=b[b['count']>= (1200 if n==1440 else n)].copy()
    b['available']=b.index
    b['atr']=pd.concat([b.high-b.low,(b.high-b.close.shift()).abs(),(b.low-b.close.shift()).abs()],axis=1).max(axis=1).rolling(14).mean()
    for k,func in [('high','max'),('low','min')]:
        p=b[k].shift(3)
        extreme=getattr(b[k].rolling(7),func)()
        b['event_'+k]=p.where(p==extreme)
        b['pivot_'+k]=b['event_'+k].ffill()
    return b

def completed_liquidity_levels(b):
    """Causal levels: values become available only after the source window closes."""
    day = b.index.normalize()
    daily = b.groupby(day).agg(day_high=('high','max'), day_low=('low','min'))
    daily.index = daily.index + pd.Timedelta(days=1)
    pd_levels = daily.reindex(b.index, method='ffill').rename(columns={'day_high':'pdh','day_low':'pdl'})

    tokyo = b.index.tz_convert('Asia/Tokyo')
    asian_mask = (tokyo.hour >= 9) & (tokyo.hour < 18)
    asian_key = pd.Series(tokyo.normalize(), index=b.index)
    asian = b.loc[asian_mask].groupby(asian_key[asian_mask]).agg(asian_high=('high','max'), asian_low=('low','min'))
    asian.index = asian.index.tz_convert('UTC') + pd.Timedelta(hours=18)
    asian_levels = asian.reindex(b.index, method='ffill')

    completed=[]
    for zone, tz in [('tokyo','Asia/Tokyo'),('london','Europe/London'),('newyork','America/New_York')]:
        local=b.index.tz_convert(tz)
        mask=(local.hour>=8)&(local.hour<17)
        key=pd.Series(local.normalize(),index=b.index)
        x=b.loc[mask].groupby(key[mask]).agg(high=('high','max'),low=('low','min'))
        x.index=x.index+pd.Timedelta(hours=17)
        x.index=x.index.tz_convert('UTC')
        x=x.rename(columns={'high':f'{zone}_high','low':f'{zone}_low'})
        completed.append(x)
    sessions=pd.concat(completed).sort_index().groupby(level=0).agg('last')
    sessions['session_high']=sessions.filter(like='_high').max(axis=1)
    sessions['session_low']=sessions.filter(like='_low').min(axis=1)
    session_levels=sessions[['session_high','session_low']].reindex(b.index,method='ffill')
    return pd.concat([pd_levels,asian_levels,session_levels],axis=1)
def signals(d,tf=(240,60,5),pip=.01,variant="external",trend="ema",sweep="pivot",structure="internal",penetration=(.1,999),recovery=0.0):
    h,m,b=[bars(d,n) for n in tf]
    e=h.close.ewm(span=50,adjust=False,min_periods=50).mean()
    slow=h.close.ewm(span=200,adjust=False,min_periods=200).mean()
    er=h.close.diff(20).abs()/h.close.diff().abs().rolling(20).sum()
    h['bias']=np.where((h.close>e)&(e>slow)&(e>e.shift(5))&(er>=.3),1,np.where((h.close<e)&(e<slow)&(e<e.shift(5))&(er>=.3),-1,0))
    if trend=='structure':
        # Confirmed HTF pivots, directional slope and same regime floor.
        ph=h.event_high.dropna(); pl=h.event_low.dropna()
        hh=(ph>ph.shift()).reindex(h.index).ffill().fillna(False)
        hl=(pl>pl.shift()).reindex(h.index).ffill().fillna(False)
        lh=(ph<ph.shift()).reindex(h.index).ffill().fillna(False)
        ll=(pl<pl.shift()).reindex(h.index).ffill().fillna(False)
        h['bias']=np.where(hh&hl&(er>=.3),1,np.where(lh&ll&(er>=.3),-1,0))
    b=b.join(h[['bias','pivot_high','pivot_low','atr','available','event_high','event_low','close']].reindex(b.index,method='ffill').add_prefix('h_'))
    b=b.join(m[['pivot_high','pivot_low','atr','available','event_high','event_low','close']].reindex(b.index,method='ffill').add_prefix('m_'))
    b[['pivot_high','pivot_low']]=b[['pivot_high','pivot_low']].shift()
    for k,func in [('high','max'),('low','min')]:
        p=b[k].shift(1)
        b['internal_'+k]=p.where(p==getattr(b[k].rolling(3),func)()).ffill().shift()
    b['retest_atr']=b.atr.shift()
    b['range_low']=b.low.rolling(12).min().shift()
    b['range_high']=b.high.rolling(12).max().shift()
    b['micro_high']=b.high.rolling(5).max().shift()
    b['micro_low']=b.low.rolling(5).min().shift()
    b=b.join(completed_liquidity_levels(b))
    state=None; prev=None; found=[]; zones={k:[] for k in ('mh','ml','hh','hl')}; lastm=lasth=None; counts=dict(bars=len(b),trend=0,zone=0,sweep=0,bos=0,retest=0,target=0)
    for t,r in zip(b.index,b.itertuples(index=False)):
        s=r.h_bias
        for prefix,stamp,last,close,atr,hi,lo in [('m',r.m_available,lastm,r.m_close,r.m_atr,r.m_event_high,r.m_event_low),('h',r.h_available,lasth,r.h_close,r.h_atr,r.h_event_high,r.h_event_low)]:
            if pd.isna(stamp) or stamp==last or not np.isfinite(atr): continue
            for suffix,val in [('h',hi),('l',lo)]:
                key=prefix+suffix
                zones[key]=[(p,w,dt) for p,w,dt in zones[key] if stamp-dt<=pd.Timedelta(days=30) and (close<=p+w if suffix=='h' else close>=p-w)]
                if np.isfinite(val): zones[key].append((val,.25*atr,stamp))
                zones[key]=zones[key][-8:]
            if prefix=='m': lastm=stamp
            else: lasth=stamp
        if prev is not None and t-prev!=pd.Timedelta(minutes=tf[2]): state=None
        prev=t
        if s not in (-1,1) or not np.isfinite(r.atr) or r.atr<=0 or t-r.h_available>pd.Timedelta(minutes=tf[0]) or t-r.m_available>pd.Timedelta(minutes=tf[1]): state=None; continue
        counts['trend']+=1
        if state:
            side,stage,stamp,ext,level,score=state
            if side!=s or (t-stamp)>pd.Timedelta(minutes=12*tf[2]) or (r.low<ext if s==1 else r.high>ext):
                state=None
            elif stage==1:
                if s*(r.close-level)>0 and s*(r.close-r.open)>=.5*r.atr:
                    state=(s,2,t,ext,level,score+15+5*int(s*(r.close-r.open)>=r.atr)); counts['bos']+=1
                continue
            else:
                touch=r.low<=level+.2*r.retest_atr and r.high>=level-.2*r.retest_atr
                if touch and s*(r.close-level)>0:
                    counts['retest']+=1
                    targets=[p-s*w for key in (('mh','hh') if s==1 else ('ml','hl')) for p,w,dt in zones[key]]
                    valid=[x for x in targets if np.isfinite(x) and s*(x-r.close)>0]
                    if valid:
                        counts['target']+=1
                        found.append((t,s,ext-s*.2*r.atr,min(valid,key=lambda x:s*(x-r.close)),r.atr,score+15+10,level,(r.low if s==1 else r.high)-s*.2*r.atr,s*(r.close-level)/r.atr,s*(r.close-r.open)/r.atr))
                    state=None
                continue
        if sweep=='range': p=r.range_low if s==1 else r.range_high
        elif sweep=='previous_day': p=r.pdl if s==1 else r.pdh
        elif sweep=='asian': p=r.asian_low if s==1 else r.asian_high
        elif sweep=='session': p=r.session_low if s==1 else r.session_high
        else: p=r.pivot_low if s==1 else r.pivot_high
        # PDH/PDL and completed session ranges are themselves objective S/R zones.
        zone_ok=(sweep in ('previous_day','asian','session')) or any(abs(p-z)<=w for z,w,dt in zones['ml' if s==1 else 'mh'])
        level=(r.micro_high if s==1 else r.micro_low) if structure=='range' else ((r.internal_high if s==1 else r.internal_low) if variant=='internal' else (r.pivot_high if s==1 else r.pivot_low))
        ext=r.low if s==1 else r.high
        wick=min(r.open,r.close)-r.low if s==1 else r.high-max(r.open,r.close)
        if zone_ok: counts['zone']+=1
        depth=s*(p-ext)/r.atr
        recovered=s*(r.close-p)/r.atr
        if zone_ok and penetration[0]<=depth<=penetration[1] and recovered>=recovery and wick>=.4*(r.high-r.low) and s*(level-r.close)>0:
            state=(s,1,t,ext,level,55); counts['sweep']+=1
    print('FUNNEL',tf,trend,sweep,structure,counts,flush=True)
    return found

def simulate(d,candidates,cost,capital=100,pip=.01,compound=True,diagnostic=False,entry_mode="market",stop_mode="sweep",buffer=.2,quality=0.0):
    idx=d.index; arr=d[['open','high','low','close']].to_numpy(); eq=peak=capital; last=-1; ledger=[]; blocked=0; eligible=0; day=None; dayeq=eq; losses=0; rejects=dict(no_fill=0,overlap=0,invalid=0,rr=0,score=0,minimum_lot=0,risk_stop=0); required=[]; order_until=-1
    for t,s,stop,target,atr,score,level,retest_stop,retest_close,retest_body in candidates:
        if retest_close<quality: continue
        j=idx.searchsorted(t)
        if j>=len(idx) or idx[j]!=t: rejects['no_fill']+=1; continue
        if j<=max(last,order_until): rejects['overlap']+=1; continue
        if stop_mode=='retest': stop=retest_stop+s*(.2-buffer)*atr
        if entry_mode=='limit':
            # Resting order only after confirmation, expires after 15 minutes.
            # Cancel on any missing minute, gap through stop, or target touched before fill.
            initial=j; filled=False; previous=None
            for q in range(j,min(len(idx),idx.searchsorted(t+pd.Timedelta(minutes=15)))):
                if q!=initial and idx[q]-idx[q-1]!=pd.Timedelta(minutes=1): break
                o,h,l,c=arr[q]
                if s*(o-stop)<=0: break
                hit=(l<=level if s==1 else h>=level)
                if hit:
                    j=q; e=level; filled=True; break
                if (h>=target if s==1 else l<=target): break
            order_until=q
            if not filled: rejects['no_fill']+=1; continue
        else: e=arr[j,0]
        t=idx[j]
        if day!=t.date(): day=t.date(); dayeq=eq; losses=0
        if s*(e-stop)<=0 or s*(target-e)<=0: rejects['invalid']+=1; continue
        stop=min(stop,e-50*pip) if s==1 else max(stop,e+50*pip)
        risk=s*(e-stop)+cost; reward=s*(target-e)-cost
        if score<90: rejects['score']+=1; continue
        if s*(target-e)<100*pip or reward<2*risk: rejects['rr']+=1; continue
        required.append(max(risk/.01,e/100))
        eligible+=1
        if eq<=.85*peak or eq<=.98*dayeq or losses>=3: blocked+=1; rejects['risk_stop']+=1; continue
        oz=min(int((eq if compound else capital)*.01/risk),int(eq*100/e))
        if diagnostic: oz=(eq if compound else capital)*.01/risk
        if oz<1 and not diagnostic: blocked+=1; rejects['minimum_lot']+=1; continue
        k=j; price=e; reason='TIME'; mfe=mae=0.0
        end=min(len(idx),idx.searchsorted(t+pd.Timedelta(hours=24)))
        for k in range(j,end):
            o,h,l,c=arr[k]; price=c
            # Exclude exit candle from excursion audit to avoid ambiguous OHLC ordering.
            if (l<=stop if s==1 else h>=stop): price=min(o,stop) if s==1 else max(o,stop); reason='SL'; break
            if (h>=target if s==1 else l<=target) and not (entry_mode=='limit' and k==j): price=target; reason='TP'; break
            mfe=max(mfe,(h-e if s==1 else e-l)); mae=max(mae,(e-l if s==1 else h-e))
        pnl=(s*(price-e)-cost)*oz; eq+=pnl; peak=max(peak,eq); losses=losses+1 if pnl<0 else 0; last=k
        ledger.append(dict(entry=t,exit=idx[k],direction=s,price=e,sl=stop,tp=target,pnl=pnl,equity=eq,R=pnl/(risk*oz),reason=reason,score=score,mfe_pre_exit=mfe,mae_pre_exit=mae,retest_close_atr=retest_close,retest_body_atr=retest_body,stop_distance=abs(e-stop),target_distance=abs(target-e),duration_minutes=(idx[k]-t).total_seconds()/60))
    print('REJECTIONS',rejects,'minimum_capital_range',([round(min(required),2),round(max(required),2)] if required else []),flush=True)
    return pd.DataFrame(ledger,columns=['entry','exit','direction','price','sl','tp','pnl','equity','R','reason','score','mfe_pre_exit','mae_pre_exit','retest_close_atr','retest_body_atr','stop_distance','target_distance','duration_minutes']),eligible,blocked
def metrics(l,eligible,blocked,capital=100):
    p=l.pnl; gp=p[p>0].sum(); gl=-p[p<0].sum(); e=np.r_[capital,l.equity.to_numpy()]
    daily=l.groupby(pd.to_datetime(l.exit,utc=True).dt.normalize()).pnl.sum()
    n=len(l); w=int((p>0).sum()); ph=w/n if n else 0
    z=1.96; den=1+z*z/n if n else 1
    center=(ph+z*z/(2*n))/den if n else 0
    half=z*np.sqrt(ph*(1-ph)/n+z*z/(4*n*n))/den if n else 0
    return dict(wr_ci_low=max(0,center-half) if n else None,wr_ci_high=min(1,center+half) if n else None,signals=eligible,blocked=blocked,trades=len(l),wins=int((p>0).sum()),losses=int((p<0).sum()),win_rate=float((p>0).mean()) if len(l) else None,net=float(p.sum()),gross_profit=float(gp),gross_loss=float(gl),pf=float(gp/gl) if gl else None,expectancy=float(p.mean()) if len(l) else None,drawdown=float(np.max(1-e/np.maximum.accumulate(e))),total_R=float(l.R.sum()))
def main():
    files=sorted(glob.glob('/tmp/xau/**/XAUUSD_1m_*.csv',recursive=True))
    if not files: raise RuntimeError('No verified historical inputs')
    d=pd.concat([pd.read_csv(f,usecols=['timestamp','open','high','low','close']) for f in files],ignore_index=True)
    n=len(d); conflicts=int(d.duplicated('timestamp',keep=False).sum())
    d=d.drop_duplicates('timestamp',keep=False).sort_values('timestamp')
    d.index=pd.to_datetime(d.pop('timestamp'),unit='ms',utc=True)
    d=d[(d.low>0)&(d.high>=d[['open','close','low']].max(axis=1))&(d.low<=d[['open','close','high']].min(axis=1))]
    coverage=dict(first=str(d.index.min()),last=str(d.index.max()),rows=len(d),input_rows=n,duplicate_rows=conflicts,missing_calendar_minutes=int((d.index.max()-d.index.min()).total_seconds()/60+1-len(d)))
    d.groupby([d.index.year,d.index.dayofweek]).size().rename('observed_minutes').to_csv(OUT/'coverage_year_weekday.csv')
    gaps=d.index.to_series().diff().dt.total_seconds().div(60)
    coverage['gaps_gt_1min']=int((gaps>1).sum()); coverage['max_gap_minutes']=float(gaps.max())
    (OUT/'coverage.json').write_text(json.dumps(coverage,indent=2))
    d=d.loc[:'2026-11-11']
    print('COVERAGE',coverage,flush=True)
    rows=[]
    tf=(60,15,5)
    # V1.8 preregistered hypotheses. No grid search or selection on OOS.
    # Depth is sweep penetration / ATR; recovery is close back inside / ATR.
    configs=[('baseline','ema','pivot','internal',(.10,999),0.00),
             ('asian_depth','ema','asian','internal',(.10,.75),0.00),
             ('asian_recovery','ema','asian','internal',(.10,.75),0.10),
             ('session_depth','ema','session','internal',(.10,.75),0.00),
             ('session_recovery','ema','session','internal',(.10,.75),0.10),
             ('previous_day_depth','ema','previous_day','internal',(.10,.75),0.00)]
    yearly=[]
    windows=[('WF_2007_2009','2007','2009'),('WF_2010_2012','2010','2012'),
             ('WF_2013_2015','2013','2015'),('WF_2016_2018','2016','2018'),
             ('WF_2019_2021','2019','2021'),('WF_2022_2024','2022','2024')]
    for name,trend,sweep,structure,penetration,recovery in configs:
        cand=signals(d,tf,variant='internal',trend=trend,sweep=sweep,structure=structure,penetration=penetration,recovery=recovery)
        for label,start,end in [('IS','2004','2015'),('OOS','2016','2022'),('reserved','2023','2025'),('extension','2026','2026')]:
            sub=d.loc[start:end]; cs=[x for x in cand if sub.index.min()<=x[0]<=sub.index.max()]
            for cost in (.42,.63):
                for diag in (False,True):
                    key=f'{name}_{label}_{cost}_{diag}'
                    l,a,b=simulate(sub,cs,cost,diagnostic=diag,entry_mode='market',stop_mode='retest')
                    l.to_csv(OUT/f'{key}.csv',index=False)
                    rows.append(dict(config=name,period=label,cost=cost,diagnostic=diag,**metrics(l,a,b)))
                    if cost==.42 and not diag:
                        days=pd.date_range(sub.index.min().normalize(),sub.index.max().normalize(),freq='D')
                        daily=l.groupby(pd.to_datetime(l.exit,utc=True).dt.normalize()).pnl.sum().reindex(days,fill_value=0)
                        eq=100+daily.cumsum(); dd=100*(eq/eq.cummax().clip(lower=100)-1)
                        pd.DataFrame(dict(pnl=daily,equity=eq,drawdown=dd)).to_csv(OUT/f'daily_{key}.csv')
                        daily.resample('ME').sum().to_csv(OUT/f'monthly_{key}.csv')
                        for y in range(int(start),int(end)+1):
                            yl=l[pd.to_datetime(l.exit,utc=True).dt.year==y]
                            yearly.append(dict(config=name,year=y,trades=len(yl),pnl=float(yl.pnl.sum()),wins=int((yl.pnl>0).sum())))
                        fig,ax=plt.subplots(2,1,figsize=(10,6)); ax[0].plot(eq); ax[1].plot(dd); ax[0].set_ylabel('Equity USD'); ax[1].set_ylabel('Drawdown %'); fig.suptitle(key); fig.tight_layout(); fig.savefig(OUT/f'{key}.png'); plt.close(fig)
                        if label=='OOS': print('OOS_LEDGER',name,l[['exit','pnl','equity']].to_json(orient='records',date_format='iso'),flush=True)
        # Non-overlapping chronological windows expose regime instability. These
        # are validation reports, not re-optimized folds.
        for label,start,end in windows:
            sub=d.loc[start:end]; cs=[x for x in cand if sub.index.min()<=x[0]<=sub.index.max()]
            l,a,b=simulate(sub,cs,.42,diagnostic=False,entry_mode='market',stop_mode='retest')
            rows.append(dict(config=name,period=label,cost=.42,diagnostic=False,**metrics(l,a,b)))
            l.to_csv(OUT/f'{name}_{label}_0.42_False.csv',index=False)
    result=pd.DataFrame(rows); result.to_csv(OUT/'results.csv',index=False)
    annual=pd.DataFrame(yearly); annual.to_csv(OUT/'yearly.csv',index=False)
    wf=result[result.period.str.startswith('WF_')].copy()
    wf['profitable']=wf.net>0
    wf.groupby('config').agg(windows=('period','count'),profitable_windows=('profitable','sum'),trades=('trades','sum'),net=('net','sum'),max_drawdown=('drawdown','max')).to_csv(OUT/'walk_forward_summary.csv')
    print(result.to_string(index=False),flush=True)
    print('ANNUAL',annual.to_json(orient='records'),flush=True)
if __name__=='__main__': main()
