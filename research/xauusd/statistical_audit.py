import glob,pathlib,itertools
import numpy as np,pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from numba import njit
out=pathlib.Path('/tmp/stat_audit');out.mkdir(exist_ok=True)
files=sorted(f for f in glob.glob('/tmp/xau/**/*.csv',recursive=True) if 'XAUUSD_1m_' in f)
d=pd.concat([pd.read_csv(f,usecols=['timestamp','open','high','low','close','volume']) for f in files],ignore_index=True).drop_duplicates('timestamp').sort_values('timestamp')
d.index=pd.to_datetime(d.timestamp,unit='ms',utc=True);d=d.loc['2006':'2025'];d=d[(d.low>0)&(d.high>=d[['open','close','low']].max(axis=1))&(d.low<=d[['open','close','high']].min(axis=1))]
idx=d.index.asi8//60000000000; o,h,l,c=[d[k].to_numpy(dtype=float) for k in ['open','high','low','close']]
prev=d.groupby(d.index.normalize()).agg({'high':'max','low':'min'}).shift(1)
@njit
def outcomes(js,dirs,sl,tp):
 n=len(js); ends=np.empty(n,np.int64); gross=np.empty(n)
 for i in range(n):
  j=js[i]; s=dirs[i]; e=o[j]; stop=e-s*sl; target=e+s*tp; k=j; ex=c[j]
  for q in range(j,min(j+240,len(o))):
   if idx[q]//1440!=idx[j]//1440 or idx[q]-idx[j]>=240: break
   k=q;ex=c[q]
   if (s==1 and l[q]<=stop) or (s==-1 and h[q]>=stop):
    ex=min(stop,o[q]) if s==1 else max(stop,o[q]);break
   if (s==1 and h[q]>=target) or (s==-1 and l[q]<=target):
    ex=target;break
  ends[i]=k;gross[i]=s*(ex-e)
 return ends,gross
@njit
def sim(js,ends,gross,mask,sl,cost,start,finish,diagnostic=False):
 eq=250.;peak=eq;dd=0.;last=-1;wins=0;gp=0.;gl=0.;n=0;blocked=0;ledger=np.zeros((len(js),3))
 for i in range(len(js)):
  j=js[i]
  if j<start or j>=finish or ends[i]>=finish or not mask[i] or j<=last:continue
  oz=min(int(max(eq,0)*.01/(sl+cost)),int(max(eq,0)*100/o[j]))
  if diagnostic: oz=max(eq,0)*.01/(sl+cost)
  if oz<=0 or (not diagnostic and oz<1):blocked+=1;continue
  p=(gross[i]-cost)*oz;eq+=p;peak=max(peak,eq);dd=max(dd,(peak-eq)/peak);last=ends[i]
  ledger[n,0]=ends[i];ledger[n,1]=p;ledger[n,2]=eq;n+=1
  if p>0:wins+=1;gp+=p
  elif p<0:gl-=p
 return n,wins,eq,dd,gp,gl,blocked,ledger[:n]

rows=[]; candidates={}; audit={}; rng=np.random.default_rng(20261205)
bounds={y:d.index.searchsorted(pd.Timestamp(f'{y}-01-01',tz='UTC')) for y in range(2006,2027)}
for tf in [5,15,30]:
 m=d.resample(f'{tf}min').agg({'open':'first','high':'max','low':'min','close':'last','volume':'sum','timestamp':'count'});m=m[m.timestamp==tf]
 day=m.index.normalize();ny=m.index.tz_convert('America/New_York'); minute=ny.hour*60+ny.minute; session=(minute>=510)&(minute<720)
 opening=(minute>=480)&(minute<510)
 hi=m.high.where(opening).groupby(ny.normalize()).transform('max');lo=m.low.where(opening).groupby(ny.normalize()).transform('min')
 # opening range only used after range has ended
 mid=m.close.rolling(20).mean();sd=m.close.rolling(20).std();z=(m.close-mid)/sd
 v=m.volume.clip(lower=0);vwap=(m.close*v).groupby(day).cumsum()/v.groupby(day).cumsum().replace(0,np.nan)
 ema=m.close.ewm(span=50,adjust=False).mean();mom=m.close.pct_change(12)
 ph=m.high.shift(1).rolling(20).max();pl=m.low.shift(1).rolling(20).min()
 m=m.join(prev.rename(columns={'high':'ph','low':'pl'}),on=day)
 def signal(a,b):return np.where(a&~b,1,np.where(b&~a,-1,0))
 atr=pd.concat([m.high-m.low,(m.high-m.close.shift()).abs(),(m.low-m.close.shift()).abs()],axis=1).max(axis=1).rolling(14).mean()
 rsi_delta=m.close.diff();up=rsi_delta.clip(lower=0).ewm(alpha=1/14,adjust=False).mean();dn=(-rsi_delta.clip(upper=0)).ewm(alpha=1/14,adjust=False).mean();rsi=100-100/(1+up/dn.replace(0,np.nan))
 fast=m.close.ewm(span=12,adjust=False).mean();slow=m.close.ewm(span=26,adjust=False).mean();macd=fast-slow;ms=macd.ewm(span=9,adjust=False).mean()
 ema200=m.close.ewm(span=200,adjust=False).mean()
 htf=m.close.ewm(span=48,adjust=False).mean();slope=htf.diff(6);vol=atr/atr.rolling(100).median()
 london=m.index.tz_convert('Europe/London');session=((london.hour>=8)&(london.hour<12))|session
 hh=m.high.shift(1).rolling(5).max();ll=m.low.shift(1).rolling(5).min()
 body=m.close-m.open;ran=(m.high-m.low).replace(0,np.nan)
 lag=m.close.shift(1); ret=m.close.pct_change(); ac=ret.rolling(30).corr(ret.shift(1)); rangehi=m.high.shift(1).rolling(40).max();rangelo=m.low.shift(1).rolling(40).min()
 # Causal empirical conditional return forecast: bins of trend and volatility.
 regime=(slope>0).astype(int)*2+(vol>1).astype(int)
 nextret=(m.close.shift(-1)-m.open.shift(-1)).where(m.index.to_series().shift(-1)-m.index.to_series()==pd.Timedelta(minutes=tf))
 signals={}
 for window in [100,300,600]:
  mu=nextret.groupby(regime).transform(lambda x:x.shift(1).rolling(window,min_periods=window).mean())
  sdreg=nextret.groupby(regime).transform(lambda x:x.shift(1).rolling(window,min_periods=window).std())
  score=mu/(sdreg/np.sqrt(window)).replace(0,np.nan)
  for threshold in [2.,3.]:
   signals[f'Conditional_{window}_{threshold}']=signal(score>threshold,score< -threshold)
 for family,sig in signals.items():
  ii=np.flatnonzero((sig!=0)&session);t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);ok=js>=0;js=js[ok];dirs=sig[ii[ok]]
  for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
   ends,gross=outcomes(js,dirs*flip,sl,sl*rr);mask=np.ones(len(js),dtype=np.bool_)
   for cost in [.1,.42,.63]:
    for diag in [False,True]:
     name=f'{family}_M{tf}_{flip}_{sl}_{rr}_{cost}_{diag}'
     a=sim(js,ends,gross,mask,sl,cost,0,bounds[2016],diag);b=sim(js,ends,gross,mask,sl,cost,bounds[2016],bounds[2023],diag)
     n,w,eq,dd,gp,gl,blocked,led=b
     rows.append(dict(name=name,family=family,tf=tf,flip=flip,sl=sl,rr=rr,cost=cost,diagnostic=diag,is_net=a[2]-250,oos_net=eq-250,is_trades=a[0],oos_trades=n,wr=w/n if n else 0,pf=gp/gl if gl else np.nan,dd=dd,monthly=n/84,blocked=blocked))
     if not diag: audit[name]=(js,ends,gross,mask,sl,cost)
     if cost==.42 and not diag:candidates[name]=(js,ends,gross,mask,sl,cost)

from scipy.stats import norm, skew, kurtosis
days=pd.date_range('2016-01-01','2022-12-31',tz='UTC')
names=list(audit); X=np.zeros((len(days),len(names))); records=[]
@njit
def replay(pr,g,sl,cost,order):
 eq=250.;peak=eq;dd=0.;blocked=0
 for k in order:
  oz=min(int(max(eq,0)*.01/(sl+cost)),int(max(eq,0)*100/pr[k]))
  if oz<1:blocked+=1;continue
  eq+=(g[k]-cost)*oz;peak=max(peak,eq);dd=max(dd,1-eq/peak)
 return eq,dd,blocked
for i,name in enumerate(names):
 js,ends,gross,mask,sl,cost=audit[name]
 b=sim(*audit[name],bounds[2016],bounds[2023]);v=b[-1]
 if len(v):
  t=pd.Series(v[:,1]/(v[:,2]-v[:,1]),index=d.index[v[:,0].astype(int)].normalize())
  X[:,i]=t.groupby(level=0).apply(lambda x:np.prod(1+x)-1).reindex(days,fill_value=0)
 records.append(dict(name=name,trades=b[0],net=b[2]-250,blocked=b[6],min_risk_capital=100*(sl+cost),min_margin_at_max_price=float(o.max()/100),cost=cost))
n,k=X.shape; means=X.mean(0); sd=X.std(0,ddof=1); sr=np.divide(means,sd,out=np.zeros(k),where=sd>0)
# White reality check, synchronized circular blocks, centered under null, cash benchmark.
rng=np.random.default_rng(20261205); B=1000; block=20
center=X-means; maxima=[]
for _ in range(B):
 ix=(rng.integers(0,n,size=(n+block-1)//block)[:,None]+np.arange(block))%n
 maxima.append(np.sqrt(n)*center[ix.ravel()[:n]].mean(0).max())
obs=np.sqrt(n)*means.max(); p=(1+np.sum(np.array(maxima)>=obs))/(B+1)
# DSR approximation, conservative trial count including previous stages; iid moment formula, not serial dependence adjusted.
trials=19884; gamma=.5772156649
ref=sr.std(ddof=1)*((1-gamma)*norm.ppf(1-1/trials)+gamma*norm.ppf(1-1/(trials*np.e)))
for i,row in enumerate(records):
 x=X[:,i]; sk=skew(x) if sd[i]>0 else 0; ku=kurtosis(x,fisher=False) if sd[i]>0 else 3
 den=1-sk*sr[i]+(ku-1)*sr[i]**2/4
 row.update(sharpe=sr[i]*np.sqrt(365),dsr=float(norm.cdf((sr[i]-ref)*np.sqrt(n-1)/np.sqrt(den))) if sd[i]>0 and den>0 else np.nan,white_rc_p=p)
 # Recompute lot and margin for each resampled nonoverlapping signal opportunity, including originally blocked opportunities.
 js,ends,gross,mask,sl,cost=audit[row['name']]; ids=[];last=-1
 for j in np.flatnonzero((js>=bounds[2016])&(ends<bounds[2023])):
  if js[j]>last:ids.append(j);last=ends[j]
 ids=np.asarray(ids,dtype=int)
 if len(ids):
  pr=o[js[ids]];g=gross[ids];m=len(ids); vals=[]
  for _ in range(1000):
   ix=((rng.integers(0,m,size=(m+9)//10)[:,None]+np.arange(10))%m).ravel()[:m]
   vals.append(replay(pr,g,sl,cost,ix))
  vals=np.asarray(vals);row.update(mc_p05=np.quantile(vals[:,0],.05),mc_median=np.median(vals[:,0]),mc_dd95=np.quantile(vals[:,1],.95),mc_blocked_median=np.median(vals[:,2]))
pd.DataFrame(records).to_csv(out/'statistical_audit.csv',index=False)
pd.DataFrame(X,index=days,columns=names).to_csv(out/'daily_returns.csv')
pd.DataFrame(rows).to_csv(out/'ranking.csv',index=False)
print('AUDIT',n,k,'WHITE_RC',p,'DSR_REF',ref,flush=True)
