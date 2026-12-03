"""Independent exploratory XAUUSD baselines; not exact paper replications."""
import argparse, glob, hashlib, json, pathlib
import numpy as np
import pandas as pd

def main():
    p=argparse.ArgumentParser(); p.add_argument('--data',nargs='+',required=True); p.add_argument('--out',required=True); a=p.parse_args()
    out=pathlib.Path(a.out); out.mkdir(parents=True,exist_ok=True)
    files=sorted(f for root in a.data for f in glob.glob(root+'/**/*.csv',recursive=True) if 'XAUUSD_1m_' in f)
    digest=hashlib.sha256(); parts=[]
    for f in files:
        raw=pathlib.Path(f).read_bytes(); digest.update(raw)
        parts.append(pd.read_csv(f,usecols=['timestamp','open','high','low','close','volume']))
    d=pd.concat(parts,ignore_index=True); del parts
    n=len(d); invalid=(~np.isfinite(d[['open','high','low','close']]).all(axis=1)) | (d.low<=0) | (d.high<d[['open','close','low']].max(axis=1)) | (d.low>d[['open','close','high']].min(axis=1))
    bad=int(invalid.sum()); d=d.loc[~invalid].sort_values('timestamp'); duplicates=int(d.timestamp.duplicated().sum()); d=d.drop_duplicates('timestamp'); d.index=pd.to_datetime(d.timestamp,unit='ms',utc=True)
    audit={'files':len(files),'raw_rows':n,'invalid_ohlc':bad,'duplicates':duplicates,'valid_rows':len(d),'first':str(d.index[0]),'last':str(d.index[-1]),'tick_volume_missing':int(d.volume.isna().sum()),'tick_volume_zero':int((d.volume==0).sum()),'gaps_over_one_minute':int((d.timestamp.diff()>60000).sum()),'sha256_concatenated_files':digest.hexdigest()}
    d.groupby(d.index.strftime('%Y-%m')).size().rename('candles').to_csv(out/'coverage.csv'); (out/'audit.json').write_text(json.dumps(audit,indent=2)); print(audit,flush=True)
    # 5-minute bars. Exclude incomplete bars; no forward-fill. Next-bar execution only.
    m=d.resample('5min').agg({'open':'first','high':'max','low':'min','close':'last','timestamp':'count'}); m=m[m.timestamp==5].drop(columns='timestamp'); del d
    m['fast']=m.close.ewm(span=50,adjust=False).mean(); m['slow']=m.close.ewm(span=200,adjust=False).mean()
    m['cross']=np.sign(m.fast-m.slow).diff(); m['ny_date']=m.index.tz_convert('America/New_York').date; m['minute']=m.index.tz_convert('America/New_York').hour*60+m.index.tz_convert('America/New_York').minute
    ledger=[]; prev=None
    for day,g in m.groupby('ny_date',sort=True):
        session=g[(g.minute>=500)&(g.minute<960)]; rng=session[session.minute<530]
        if len(rng)!=6 or len(session)<80 or session.minute.iloc[-1]!=955: prev=(g.high.max(),g.low.min()); continue
        rhi,rlo=rng.high.max(),rng.low.min(); s=session[session.minute>=530];
        for name in ['ORB30','EMA50_200','PRIOR_DAY_SWEEP']:
            c=s.close.to_numpy(); h=s.high.to_numpy(); l=s.low.to_numpy(); x=s.cross.to_numpy()
            if name=='ORB30': signals=np.where(c>rhi,1,np.where(c<rlo,-1,0))
            elif name=='EMA50_200': signals=np.where(x>0,1,np.where(x<0,-1,0))
            elif prev: signals=np.where((l<prev[1])&(c>prev[1]),1,np.where((h>prev[0])&(c<prev[0]),-1,0))
            else: continue
            ids=np.flatnonzero((signals[:-1]!=0)&(np.diff(s.index.asi8)==300_000_000_000))
            if not len(ids): continue
            i=int(ids[0])+1; direction=int(signals[i-1]); entry=float(s.open.iloc[i]); exit_=float(s.close.iloc[-1]); gross=direction*(exit_-entry)*10 # fixed 0.10 lot = 10 oz
            ledger.append((name,str(s.index[i]),str(s.index[-1]+pd.Timedelta(minutes=5)),direction,entry,exit_,gross))
        prev=(g.high.max(),g.low.min())
    t=pd.DataFrame(ledger,columns=['strategy','entry_time','exit_time','direction','entry','exit','gross_usd']); t['month']=pd.to_datetime(t.exit_time,utc=True).dt.strftime('%Y-%m'); t['net_usd']=t.gross_usd-4.2 # $0.32 spread + $0.10 round-trip slippage per oz
    t.to_csv(out/'ledger.csv',index=False)
    rows=[]; monthly=[]
    for name,g in t.groupby('strategy'):
        for cost in [0,4.2,6.3,8.4]:
            net=g.gross_usd-cost; eq=10000+net.cumsum(); dd=(eq.cummax().clip(lower=10000)-eq)/eq.cummax().clip(lower=10000); months=net.groupby(g.month).sum().reindex(pd.period_range(d_start:=pd.Timestamp(audit['first']).strftime('%Y-%m'),pd.Timestamp(audit['last']).strftime('%Y-%m'),freq='M').astype(str),fill_value=0)
            rows.append(dict(strategy=name,cost_usd=cost,trades=len(g),win_rate=(net>0).mean(),net_usd=net.sum(),profit_factor=net[net>0].sum()/abs(net[net<0].sum()),max_drawdown=dd.max(),positive_month_ratio=(months>0).mean(),expectancy=net.mean(),recent_12m=months.iloc[-12:].sum()))
            if cost==4.2: monthly.append(months.rename(name))
    pd.DataFrame(rows).to_csv(out/'metrics.csv',index=False); pd.concat(monthly,axis=1).to_csv(out/'monthly.csv'); print(pd.DataFrame(rows).to_string(index=False),flush=True)

if __name__=='__main__': main()
