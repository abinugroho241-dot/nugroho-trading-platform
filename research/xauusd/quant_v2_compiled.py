"""Exploratory fixed-rule screen, not independent holdout or production trading."""
import hashlib,zipfile,json
from pathlib import Path
import pandas as pd,numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier,HistGradientBoostingClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.calibration import CalibratedClassifierCV
from sklearn.frozen import FrozenEstimator
from sklearn.metrics import brier_score_loss
P=Path('quant_final');P.mkdir(exist_ok=True)
assert hashlib.sha256(Path('source.zip').read_bytes()).hexdigest()=='ef24df726a5bf132f2e481bbb2b68a0a2fc446399a4129607ada50f1252dc2c8'
b=pd.read_csv(zipfile.ZipFile('source.zip').open('xauusd_m5.csv'));b.index=pd.to_datetime(b.pop('time'),utc=True);b=b.loc[:'2025-12-31'];c=b.close
a=(b.high-b.low).rolling(24).mean();vol=c.pct_change().rolling(24).std();q=vol.rolling(5760,min_periods=576).quantile(.75)
r={n:c.pct_change(n) for n in [3,6,12]};z=(c-c.rolling(48).mean())/c.rolling(48).std();rz=(c.pct_change()-c.pct_change().rolling(288).mean())/c.pct_change().rolling(288).std()
s={}; horizons={}
for n,v in r.items():
 s[f'QT01_{n*5}']=np.sign(v);s[f'QT01_highvol_{n*5}']=np.sign(v).where(vol>q,0)
s['QT02_trend']=np.sign(r[12]).where(vol>q,0);s['QT02_sideways']=-np.sign(z).where((vol<q)&(abs(z)>2),0)
for n in [1,3,6,12]:
 for name,v in [('price',z),('return',rz)]:
  k=f'QT03_{name}_{n*5}';s[k]=-np.sign(v).where(abs(v)>2,0);horizons[k]=n
hour=b.index.hour;day=b.index.dayofweek
future=b.open.shift(-4)-b.open.shift(-1)
valid=pd.Series((b.index.to_series().shift(-4)-b.index.to_series()).dt.total_seconds().eq(1200),index=b.index)
future=future.where(valid)
train=b.index < pd.Timestamp('2023-01-01',tz='UTC')-pd.Timedelta(minutes=25)
tod=pd.DataFrame({'hour':hour,'day':day,'future':future}).loc[train].groupby(['day','hour']).future.agg(['mean','count'])
tod.to_csv(P/'time_of_day_development.csv')
edge=tod['mean'].where(tod['count']>=100);threshold=edge.abs().quantile(.9)
s['QT04']=pd.Series([np.sign(edge.get((d,h),0)) if abs(edge.get((d,h),0))>=threshold else 0 for d,h in zip(day,hour)],index=b.index)
s['QT04']=s['QT04'].where(b.index.year>=2023,0)
rng=b.high-b.low;small=rng.shift().rolling(12).mean()<rng.shift().rolling(576).quantile(.25)
hi=b.high.shift().rolling(6).max();lo=b.low.shift().rolling(6).min()
s['QT05_cont']=pd.Series(np.where(small&(c>hi),1,np.where(small&(c<lo),-1,0)),index=b.index)
s['QT05_false']=pd.Series(np.where(small&(b.high>hi)&(c<hi),-1,np.where(small&(b.low<lo)&(c>lo),1,0)),index=b.index)
X=pd.DataFrame({'r3':r[3],'r6':r[6],'r12':r[12],'vol':vol,'range':rng/c,'z':z,'rz':rz,'hour_sin':np.sin(hour*np.pi/12),'hour_cos':np.cos(hour*np.pi/12),'day':day},index=b.index).replace([np.inf,-np.inf],np.nan).fillna(0)
y=(future>0).astype(int);ml=[]
for name,model in [('logistic',lambda:make_pipeline(StandardScaler(),LogisticRegression(max_iter=300))),('forest',lambda:RandomForestClassifier(n_estimators=40,max_depth=5,min_samples_leaf=100,n_jobs=2,random_state=42)),('hgb',lambda:HistGradientBoostingClassifier(max_iter=50,max_leaf_nodes=15,random_state=42))]:
 signal=pd.Series(0,index=b.index)
 for year in [2022,2023,2024,2025]:
  start=pd.Timestamp(f'{year}-01-01',tz='UTC');cal=start-pd.Timedelta(days=90)
  fit=(b.index<cal-pd.Timedelta(minutes=25))&(b.index>=start-pd.Timedelta(days=365))&future.notna()
  cv=(b.index>=cal)&(b.index<start-pd.Timedelta(minutes=25))&future.notna();test=(b.index.year==year)
  est=model();est.fit(X.loc[fit].iloc[::3],y.loc[fit].iloc[::3]);est=CalibratedClassifierCV(FrozenEstimator(est),method='sigmoid');est.fit(X.loc[cv].iloc[::3],y.loc[cv].iloc[::3]);prob=est.predict_proba(X.loc[test])[:,1];signal.loc[test]=np.where(prob>=.55,1,np.where(prob<=.45,-1,0));mask=future.loc[test].notna();ml.append(dict(model=name,year=year,brier=float(brier_score_loss(y.loc[test][mask],prob[mask]))))
 s['QT06_'+name]=signal
 print('model',name,flush=True)
s['baseline']=np.sign(c.diff());json.dump(ml,open(P/'ml_calibration.json','w'),indent=2)
# fixed signal diagnostic, then non-overlapping minimum-lot execution.
rows=b[['open','high','low','close']].to_numpy();ts=b.index;atr=a.to_numpy();results=[]
def simulate(key,signal,rr,spread,hold):
 eq=250.;pos=None;ledger=[];skip=0;busy=0;curve=[];peak=250;dd=0;cost=.07;sl=.05
 import ctypes
 lib=ctypes.CDLL(str(Path('quant_engine.so').resolve()));ptr=np.ctypeslib.ndpointer(dtype=np.float64,flags='C_CONTIGUOUS');iptr=np.ctypeslib.ndpointer(dtype=np.int64,flags='C_CONTIGUOUS');cntptr=np.ctypeslib.ndpointer(dtype=np.int32,flags='C_CONTIGUOUS')
 lib.run.argtypes=[ctypes.c_int,ptr,ptr,ptr,iptr,ctypes.c_int,ctypes.c_double,ctypes.c_double,ptr,ptr,cntptr];lib.run.restype=ctypes.c_int
 curve=np.zeros(len(rows));raw=np.zeros((len(rows),7));counts=np.zeros(2,dtype=np.int32)
 nt=lib.run(len(rows),np.ascontiguousarray(rows,dtype=float),np.ascontiguousarray(atr,dtype=float),np.ascontiguousarray(signal,dtype=float),np.ascontiguousarray(ts.asi8),hold,rr,spread,curve,raw,counts)
 skip,busy=map(int,counts);ledger=[(ts[int(i)],ts[int(j)],int(d),p,e,int(oz),['SL','TP','time'][int(why)]) for i,j,d,p,e,oz,why in raw[:nt]]
 dd=float(np.max(1-curve/np.maximum.accumulate(curve)))
 t=pd.DataFrame(ledger,columns=['entry','exit','side','pnl','equity','oz','reason']);daily=pd.Series(curve,index=ts).resample('D').last().dropna();p=t.pnl;oo=t.loc[t.exit>=pd.Timestamp('2023-01-01',tz='UTC'),'pnl'] if len(t) else p
 def metrics(p):
  loss=-p[p<0].sum();return dict(n=len(p),net=float(p.sum()),wr=float((p>0).mean()*100) if len(p) else None,pf=float(p[p>0].sum()/loss) if loss else None,expectancy=float(p.mean()) if len(p) else None)
 ret=daily.pct_change().dropna();sh=float(ret.mean()/ret.std()*np.sqrt(252)) if ret.std()>0 else None
 t.to_csv(P/(key+'_trades.csv'),index=False);daily.to_csv(P/(key+'_equity.csv'))
 return dict(key=key,**metrics(p),oos=metrics(oo),dd=dd*100,sharpe=sh,skipped=skip,busy=busy)
for name,sig in s.items():
 sig=sig.fillna(0);mask=(b.index.year>=2023)&(sig!=0)&future.notna();gross=(sig*future).loc[mask];print(name,'signal',len(gross),float(gross.mean()),flush=True)
 for rr in [1,1.5,2,2.5,3]:
  for spread in [.32,.5,1.]:
   key=f'{name}_{rr}_{spread}';res=simulate(key,sig.to_numpy(),rr,spread,horizons.get(name,3));res.update(signal_n=len(gross),signal_mean=float(gross.mean()) if len(gross) else None,signal_wr=float((gross>0).mean()*100) if len(gross) else None);results.append(res)
   (P/'results.json').write_text(json.dumps(results,indent=2))
 print('done',name,flush=True)
