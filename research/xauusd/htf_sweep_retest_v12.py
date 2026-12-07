"""Research only. OHLC timestamps are bar-open UTC; use completed bars only."""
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
def signals(d,tf=(240,60,5),pip=.01):
    h,m,b=[bars(d,n) for n in tf]
    e=h.close.ewm(span=50,adjust=False,min_periods=50).mean()
    slow=h.close.ewm(span=200,adjust=False,min_periods=200).mean()
    er=h.close.diff(20).abs()/h.close.diff().abs().rolling(20).sum()
    h['bias']=np.where((h.close>e)&(e>slow)&(e>e.shift(5))&(er>=.3),1,np.where((h.close<e)&(e<slow)&(e<e.shift(5))&(er>=.3),-1,0))
    b=b.join(h[['bias','pivot_high','pivot_low','atr','available','event_high','event_low','close']].reindex(b.index,method='ffill').add_prefix('h_'))
    b=b.join(m[['pivot_high','pivot_low','atr','available','event_high','event_low','close']].reindex(b.index,method='ffill').add_prefix('m_'))
    b[['pivot_high','pivot_low']]=b[['pivot_high','pivot_low']].shift()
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
                touch=r.low<=level+.2*r.atr and r.high>=level-.2*r.atr
                if touch and s*(r.close-level)>0:
                    counts['retest']+=1
                    targets=[p-s*w for key in (('mh','hh') if s==1 else ('ml','hl')) for p,w,dt in zones[key]]
                    valid=[x for x in targets if np.isfinite(x) and s*(x-r.close)>0]
                    if valid:
                        counts['target']+=1
                        found.append((t,s,ext-s*.2*r.atr,min(valid,key=lambda x:s*(x-r.close)),r.atr,score+15+10))
                    state=None
                continue
        p=r.pivot_low if s==1 else r.pivot_high
        zone_ok=any(abs(p-z)<=w for z,w,dt in zones['ml' if s==1 else 'mh'])
        level=r.pivot_high if s==1 else r.pivot_low
        ext=r.low if s==1 else r.high
        wick=min(r.open,r.close)-r.low if s==1 else r.high-max(r.open,r.close)
        if zone_ok: counts['zone']+=1
        if zone_ok and s*(p-ext)>=.1*r.atr and s*(r.close-p)>0 and wick>=.4*(r.high-r.low) and s*(level-r.close)>0:
            state=(s,1,t,ext,level,55); counts['sweep']+=1
    print('FUNNEL',tf,counts,flush=True)
    return found

def simulate(d,candidates,cost,capital=100,pip=.01,compound=True,diagnostic=False):
    idx=d.index; arr=d[['open','high','low','close']].to_numpy(); eq=peak=capital; last=-1; ledger=[]; blocked=0; eligible=0; day=None; dayeq=eq; losses=0
    for t,s,stop,target,atr,score in candidates:
        j=idx.searchsorted(t)
        if j>=len(idx) or idx[j]!=t or j<=last: continue
        if day!=t.date(): day=t.date(); dayeq=eq; losses=0
        e=arr[j,0]
        if s*(e-stop)<=0 or s*(target-e)<=0: continue
        stop=min(stop,e-50*pip) if s==1 else max(stop,e+50*pip)
        risk=s*(e-stop)+cost; reward=s*(target-e)-cost
        if score<90 or s*(target-e)<100*pip or reward<2*risk: continue
        eligible+=1
        if eq<=.85*peak or eq<=.98*dayeq or losses>=3: blocked+=1; continue
        oz=min(int((eq if compound else capital)*.01/risk),int(eq*100/e))
        if diagnostic: oz=(eq if compound else capital)*.01/risk
        if oz<1 and not diagnostic: blocked+=1; continue
        k=j; price=e; reason='TIME'
        end=min(len(idx),idx.searchsorted(t+pd.Timedelta(hours=24)))
        for k in range(j,end):
            o,h,l,c=arr[k]; price=c
            if (l<=stop if s==1 else h>=stop): price=min(o,stop) if s==1 else max(o,stop); reason='SL'; break
            if (h>=target if s==1 else l<=target): price=target; reason='TP'; break
        pnl=(s*(price-e)-cost)*oz; eq+=pnl; peak=max(peak,eq); losses=losses+1 if pnl<0 else 0; last=k
        ledger.append(dict(entry=t,exit=idx[k],direction=s,price=e,sl=stop,tp=target,pnl=pnl,equity=eq,R=pnl/(risk*oz),reason=reason,score=score))
    return pd.DataFrame(ledger,columns=['entry','exit','direction','price','sl','tp','pnl','equity','R','reason','score']),eligible,blocked
def metrics(l,eligible,blocked,capital=100):
    p=l.pnl; gp=p[p>0].sum(); gl=-p[p<0].sum(); e=np.r_[capital,l.equity.to_numpy()]
    daily=l.groupby(pd.to_datetime(l.exit,utc=True).dt.normalize()).pnl.sum()
    return dict(signals=eligible,blocked=blocked,trades=len(l),wins=int((p>0).sum()),losses=int((p<0).sum()),win_rate=float((p>0).mean()) if len(l) else None,net=float(p.sum()),gross_profit=float(gp),gross_loss=float(gl),pf=float(gp/gl) if gl else None,expectancy=float(p.mean()) if len(l) else None,drawdown=float(np.max(1-e/np.maximum.accumulate(e))),total_R=float(l.R.sum()))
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
    d=d.loc[:'2026-11-11']; candidates=signals(d); print('Coverage',coverage,'candidates',len(candidates),flush=True)
    rows=[]
    for label,start,end in [('IS','2004','2015'),('OOS','2016','2022'),('reserved','2023','2025')]:
        sub=d.loc[start:end]; cand=[x for x in candidates if sub.index.min()<=x[0]<=sub.index.max()]
        for cost in (.42,.63):
            for compound in (False,True):
                l,a,b=simulate(sub,cand,cost,compound=compound); key=f'{label}_{cost}_{compound}'
                l.to_csv(OUT/f'{key}.csv',index=False)
                rows.append(dict(period=label,cost=cost,compound=compound,**metrics(l,a,b)))
                days=pd.date_range(sub.index.min().normalize(),sub.index.max().normalize(),freq='D')
                daily=l.groupby(pd.to_datetime(l.exit,utc=True).dt.normalize()).pnl.sum().reindex(days,fill_value=0)
                equity=100+daily.cumsum(); dd=100*(equity/equity.cummax().clip(lower=100)-1)
                pd.DataFrame(dict(pnl=daily,equity=equity,drawdown=dd)).to_csv(OUT/f'daily_{key}.csv')
                daily.resample('YE').sum().to_csv(OUT/f'yearly_{key}.csv')
                daily.resample('ME').sum().to_csv(OUT/f'monthly_{key}.csv')
                if cost==.42 and compound:
                    fig,ax=plt.subplots(2,1,figsize=(10,6)); ax[0].plot(equity); ax[1].plot(dd); ax[0].set_ylabel('Equity USD'); ax[1].set_ylabel('Drawdown %'); fig.suptitle(key); fig.tight_layout(); fig.savefig(OUT/f'{key}.png'); plt.close(fig)
    for tf in [(240,60,5),(60,15,5),(1440,240,60)]:
        cand=signals(d,tf)
        for label,start,end in [('IS','2004','2015'),('OOS','2016','2022'),('reserved','2023','2025'),('extension','2026','2026')]:
            sub=d.loc[start:end]; cs=[x for x in cand if sub.index.min()<=x[0]<=sub.index.max()]
            for pip in (.01,.1):
                for diagnostic in (False,True):
                    l,a,b=simulate(sub,cs,.42,pip=pip,diagnostic=diagnostic)
                    key=f'{tf[0]}_{tf[1]}_{tf[2]}_{label}_{pip}_{diagnostic}'
                    l.to_csv(OUT/f'diagnostic_{key}.csv',index=False)
                    if diagnostic and pip==.01:
                        days=pd.date_range(sub.index.min().normalize(),sub.index.max().normalize(),freq='D')
                        daily=l.groupby(pd.to_datetime(l.exit,utc=True).dt.normalize()).pnl.sum().reindex(days,fill_value=0)
                        equity=100+daily.cumsum()
                        dd=100*(equity/equity.cummax().clip(lower=100)-1)
                        fig,ax=plt.subplots(2,1,figsize=(10,6)); ax[0].plot(equity); ax[1].plot(dd); ax[0].set_ylabel('Hypothetical equity USD'); ax[1].set_ylabel('Drawdown %'); fig.suptitle(key); fig.tight_layout(); fig.savefig(OUT/f'diagnostic_{key}.png'); plt.close(fig)
                    rows.append(dict(period=label,cost=.42,compound=True,tf=str(tf),pip=pip,diagnostic=diagnostic,**metrics(l,a,b)))
    pd.DataFrame(rows).to_csv(OUT/'results.csv',index=False)
    print(pd.DataFrame(rows).to_string(index=False),flush=True)
if __name__=='__main__': main()
