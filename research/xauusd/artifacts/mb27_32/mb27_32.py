"""Annual expanding fit, hourly decisions, executable cost proxy; exploratory."""
from mb_discovery import *
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier,HistGradientBoostingClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from itertools import product
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z: raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 m,_=aggregate(raw,5);m=m.set_index('timestamp')
 c=m.close;atr=(m.high-m.low).rolling(24).mean().shift()
 x=pd.DataFrame({f'r{k}':(c-c.shift(k))/atr for k in [1,3,6,12,24]})
 x['vol']=atr/c;x['hour_sin']=np.sin(m.index.hour*2*np.pi/24);x['hour_cos']=np.cos(m.index.hour*2*np.pi/24)
 x['er']=(c-c.shift(12)).abs()/c.diff().abs().rolling(12).sum()
 x=x.replace([np.inf,-np.inf],np.nan).dropna();x=x[(x.index.minute==0)&(x.index.hour>=6)&(x.index.hour<18)]
 # Training labels only: exact future hour close, unavailable labels excluded from fitting, never inference.
 future=c.reindex(x.index+pd.Timedelta(hours=1)).to_numpy()
 target=pd.Series(future-c.reindex(x.index).to_numpy(),index=x.index)
 out=Path('mb27_32_out');out.mkdir(exist_ok=True);rows=[];preds=[]
 for year in [2023,2024,2025]:
  cutoff=pd.Timestamp(str(year),tz='UTC')
  tr=(x.index+pd.Timedelta(hours=1)<cutoff)&target.notna()&(target!=0)
  te=x.index.year==year
  a=x.loc[tr];b=x.loc[te];y=(target.loc[tr]>0).astype(int)
  models=[make_pipeline(StandardScaler(),LogisticRegression(C=.1,max_iter=300)),RandomForestClassifier(n_estimators=80,max_depth=4,min_samples_leaf=100,random_state=42,n_jobs=2),HistGradientBoostingClassifier(max_iter=60,max_leaf_nodes=7,l2_regularization=5,random_state=42)]
  ps=[model.fit(a,y).predict_proba(b)[:,1] for model in models]
  p,q,r=ps
  mapping={'MB27':(p,.5),'MB28':(p,.55),'MB29':(q,.55),'MB30':(r,.60),'MB31':(q,.60),'MB32':((p+q+r)/3,.55)}
  for name,(prob,th) in mapping.items():
   sig=pd.Series(np.where(prob>=th,1,np.where(prob<=1-th,-1,0)),index=b.index)
   valid=target.loc[b.index].notna()&(sig!=0)
   acc=(sig[valid]==np.sign(target.loc[b.index][valid])).mean()
   preds.append(dict(strategy=name,year=year,signals=int((sig!=0).sum()),accuracy=acc))
   for rr,cost in product([1.5,2],[.4,.8]):
    d,blocked,dd=simulate(raw,m,pd.Series(1.,index=m.index),sig,rr,cost,start=str(year),end=str(year+1))
    key=f'{name}_{year}_{rr}_{cost}';d.to_csv(out/f'{key}.csv',index=False)
    rows.append(dict(strategy=name,year=year,rr=rr,cost=cost,**metrics(d.pnl),blocked=blocked,mtm_dd=dd))
 pd.DataFrame(rows).to_csv(out/'summary.csv',index=False);pd.DataFrame(preds).to_csv(out/'predictions.csv',index=False)
 print(pd.DataFrame(rows).groupby(['strategy','rr','cost']).agg(n=('n','sum'),net=('net','sum'),positive=('net',lambda z:(z>0).sum())).round(2))
 print(pd.DataFrame(preds).to_string(index=False))
if __name__=='__main__':main()
