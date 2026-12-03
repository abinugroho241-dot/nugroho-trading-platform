import argparse, glob, hashlib, json, pathlib, subprocess
import numpy as np
import pandas as pd
from scipy.stats import t as student

HORIZONS=(1,3,5,10,15,30)
COST=.42
FEATURES=('all','bull','bear','bull3','bear3','upper_wick','lower_wick','doji','inside','outside','engulf_bull','engulf_bear','break_high20','break_low20','false_high20','false_low20','expansion','compression','volume_expansion','volume_contraction','up_trend','down_trend','sideways')

def load(roots,out):
    files=sorted(f for root in roots for f in glob.glob(root+'/**/*.csv',recursive=True) if 'XAUUSD_1m_' in f)
    sha=hashlib.sha256(); parts=[]; mismatch=0
    for f in files:
        sha.update(pathlib.Path(f).read_bytes()); x=pd.read_csv(f); iso=pd.to_datetime(x.datetime_utc,utc=True).astype('int64')//1_000_000; mismatch+=int((iso!=x.timestamp).sum()); x=x.loc[iso==x.timestamp,['timestamp','open','high','low','close','volume']]; parts.append(x)
    d=pd.concat(parts,ignore_index=True); del parts
    raw=len(d)+mismatch; valid=np.isfinite(d[['open','high','low','close']]).all(axis=1)&(d.low>0)&(d.high>=d[['open','close','low']].max(axis=1))&(d.low<=d[['open','close','high']].min(axis=1)); invalid=int((~valid).sum()); d=d.loc[valid].sort_values('timestamp'); duplicates=int(d.timestamp.duplicated().sum()); d=d.drop_duplicates('timestamp'); d.index=pd.to_datetime(d.timestamp,unit='ms',utc=True)
    audit=dict(raw_rows=raw,valid_rows=len(d),files=len(files),timestamp_mismatch=mismatch,invalid_ohlc=invalid,duplicates=duplicates,first=str(d.index[0]),last=str(d.index[-1]),gaps=int((d.timestamp.diff()>60000).sum()),tick_volume_missing=int(d.volume.isna().sum()),tick_volume_nonpositive=int((d.volume<=0).sum()),sha256=sha.hexdigest(),status='WARNING',reason='Coverage is sparse in early years; no verified bid/ask or exchange calendar.')
    manifest={r:subprocess.check_output(['git','-C',r,'rev-parse','HEAD'],text=True).strip() for r in roots}; (out/'data_manifest.json').write_text(json.dumps(manifest,indent=2)); (out/'data_audit.json').write_text(json.dumps(audit,indent=2)); print(audit,flush=True)
    return d

def flags(b,tf):
    o,h,l,c,v=(b[x].to_numpy() for x in ('open','high','low','close','volume')); n=len(b); ix=b.index.asi8//60_000_000_000
    prior=np.r_[False,np.diff(ix)==tf]; cont20=np.r_[np.zeros(min(20,n),dtype=bool),ix[20:]-ix[:-20]==20*tf] if n>20 else np.zeros(n,dtype=bool)
    bull=c>o; bear=c<o; rng=h-l; body=np.abs(c-o); prev=lambda a:np.r_[np.nan,a[:-1]]
    hi=b.high.shift(1).rolling(20).max().to_numpy(); lo=b.low.shift(1).rolling(20).min().to_numpy(); ar=(b.high-b.low).shift(1).rolling(20).median().to_numpy(); av=b.volume.shift(1).rolling(20).median().to_numpy(); c20=b.close.shift(20).to_numpy(); p3=prior&np.r_[False,prior[:-1]]
    return [np.ones(n,bool),bull,bear,p3&bull&(prev(bull)==1)&(b.close.shift(2)>b.open.shift(2)).to_numpy(),p3&bear&(prev(bear)==1)&(b.close.shift(2)<b.open.shift(2)).to_numpy(),(rng>0)&(h-np.maximum(o,c)>=.6*rng),(rng>0)&(np.minimum(o,c)-l>=.6*rng),(rng>0)&(body<=.1*rng),prior&(h<=prev(h))&(l>=prev(l)),prior&(h>prev(h))&(l<prev(l)),prior&bull&(prev(bear)==1)&(o<=prev(c))&(c>=prev(o)),prior&bear&(prev(bull)==1)&(o>=prev(c))&(c<=prev(o)),cont20&(c>hi),cont20&(c<lo),cont20&(h>hi)&(c<=hi),cont20&(l<lo)&(c>=lo),cont20&(ar>0)&(rng>=2*ar),cont20&(ar>0)&(rng<=.5*ar),cont20&(av>0)&(v>=2*av),cont20&(av>0)&(v<=.5*av),cont20&(ar>0)&(c-c20>=3*ar),cont20&(ar>0)&(c-c20<=-3*ar),cont20&(ar>0)&(np.abs(c-c20)<=ar)]

def bh(p):
    p=np.asarray(p); order=np.argsort(p); q=np.empty(len(p)); q[order]=np.minimum(1,np.minimum.accumulate((p[order]*len(p)/np.arange(1,len(p)+1))[::-1])[::-1]); return q

def run():
    a=argparse.ArgumentParser(); a.add_argument('--data',nargs='+',required=True); a.add_argument('--out',required=True); a=a.parse_args(); out=pathlib.Path(a.out); out.mkdir(parents=True,exist_ok=True)
    d=load(a.data,out); day=d.index.normalize(); daily=d.groupby(day).size(); good_days=daily[(daily>=300)&(daily.index.dayofweek<5)].index
    counts=pd.Series(1,index=good_days).groupby(good_days.strftime('%Y-%m')).sum(); months=pd.period_range(d.index[0].strftime('%Y-%m'),d.index[-1].strftime('%Y-%m'),freq='M').astype(str); m=len(months); coverage=d.groupby(d.index.strftime('%Y-%m')).size().reindex(months,fill_value=0).to_frame('candles'); coverage['qualified_days']=counts.reindex(months,fill_value=0); coverage['qualified']=(coverage.qualified_days>=10); coverage.iloc[[0,-1],coverage.columns.get_loc('qualified')]=False; coverage.to_csv(out/'coverage.csv')
    qual=coverage.qualified.to_numpy(); ys=np.array([int(s[:4]) for s in months]); periods=[(ys<=2014)&qual,(ys>=2015)&(ys<=2020)&qual,(ys>=2021)&qual]; minute=d.index.asi8//60_000_000_000; opens=d.open.to_numpy(); dates=minute//1440; allow=np.isin(day.asi8,good_days.asi8); m1id=(d.index.year.to_numpy()-int(months[0][:4]))*12+d.index.month.to_numpy()-int(months[0][5:]); rows=[]; monthly_records=[]
    for tf in (1,5,15):
        b=d if tf==1 else d.resample(f'{tf}min').agg({'open':'first','high':'max','low':'min','close':'last','volume':'sum','timestamp':'count'}).query('timestamp==@tf')
        f=flags(b,tf); entry_min=b.index.asi8//60_000_000_000+tf; ix=np.searchsorted(minute,entry_min); safe=np.minimum(ix,len(d)-1); valid=(ix<len(d))&(minute[safe]==entry_min)&allow[safe]&qual[m1id[safe]]; slot=(entry_min%1440)//15; mon=m1id[safe]
        for h in HORIZONS:
            ex=np.minimum(safe+h,len(d)-1); ok=valid&(safe+h<len(d))&(minute[ex]-minute[safe]==h)&(dates[ex]==dates[safe]); ids=np.flatnonzero(ok); pnl=opens[ex[ids]]-opens[safe[ids]]; mi=mon[ids]; sl=slot[ids];
            for name,mask in list(zip(FEATURES,f))+[(f'utc_slot_{s:02d}',None) for s in range(96)]:
                chosen=(sl==int(name[-2:])) if mask is None else mask[ids]; x=pnl[chosen]; mm=mi[chosen]; n=np.bincount(mm,minlength=m); gross=np.bincount(mm,weights=x,minlength=m)
                for sign,side in [(1,'BUY'),(-1,'SELL')]:
                    net=sign*gross-COST*n; vals=np.divide(net,n,out=np.zeros(m),where=n>0); rec={'tf':tf,'horizon':h,'feature':name,'side':side};
                    for k,pm in zip(('discovery','validation','recent'),periods):
                        z=pm&(n>0); nn=int(n[z].sum()); v=vals[z]; mean=float(net[z].sum()/nn) if nn else np.nan; se=v.std(ddof=1)/np.sqrt(len(v)) if len(v)>1 else 0.; p=float(student.sf(v.mean()/se,len(v)-1)) if se>0 else 1.; rec.update({k+'_n':nn,k+'_months':int(z.sum()),k+'_net_mean':mean,k+'_positive_month_ratio':float((net[pm]>0).mean()),k+'_p':p,k+'_stress_mean':mean-.42,k+'_gross_mean':mean+.42})
                    rows.append(rec)
            print('screened',tf,h,'valid observations',len(ids),flush=True)
        del f,b
    r=pd.DataFrame(rows); r['discovery_q']=bh(r.discovery_p); r['discovery_bonferroni']=np.minimum(1,r.discovery_p*len(r)); eligible=(r.discovery_n>=500)&(r.discovery_months>=60)&(r.discovery_q<=.05)&(r.discovery_stress_mean>0)&(r.discovery_positive_month_ratio>=.7); r['discovery_eligible']=eligible; top=r[eligible].sort_values(['discovery_positive_month_ratio','discovery_stress_mean'],ascending=False).head(5).copy(); top['validation_pass']=(top.validation_net_mean>0)&(top.validation_stress_mean>0)&(top.validation_positive_month_ratio>=.7); top['recent_pass']=(top.recent_net_mean>0)&(top.recent_stress_mean>0)&(top.recent_positive_month_ratio>=.7); top['status']=np.where(top.validation_pass&top.recent_pass,'PENDING_EXECUTABLE_VALIDATION','REJECTED'); r.to_csv(out/'hypothesis_registry.csv',index=False); top.to_csv(out/'candidate_strategies.csv',index=False); r[r.feature.str.startswith('utc_slot')].to_csv(out/'session_analysis.csv',index=False); r[~r.feature.str.startswith('utc_slot')].to_csv(out/'market_behavior.csv',index=False); summary={'hypotheses':len(r),'qualified_months':int(qual.sum()),'discovery_months':int(periods[0].sum()),'validation_months':int(periods[1].sum()),'recent_months':int(periods[2].sum()),'discovery_positive_net':int((r.discovery_net_mean>0).sum()),'discovery_fdr':int((r.discovery_q<=.05).sum()),'discovery_eligible':int(eligible.sum()),'shortlisted':len(top),'passed_both':int((top.validation_pass&top.recent_pass).sum())}; (out/'summary.json').write_text(json.dumps(summary,indent=2)); print(summary,flush=True); print(r.sort_values('discovery_net_mean',ascending=False).head(10).to_string(index=False),flush=True)

if __name__=='__main__': run()
