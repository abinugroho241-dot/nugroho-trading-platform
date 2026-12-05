import glob,pathlib,itertools
import numpy as np,pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from numba import njit
out=pathlib.Path('/tmp/stage8');out.mkdir(exist_ok=True)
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

rows=[]; candidates={}; rng=np.random.default_rng(20261205)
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
 # Estimate next-bar directional tendency from previous observations of the same NY clock slot only.
 slot=pd.Series(minute,index=m.index)
 nextret=(m.close.shift(-1)-m.open.shift(-1)).where(m.index.to_series().shift(-1)-m.index.to_series()==pd.Timedelta(minutes=tf))
 signals={}
 for window in [30,60,120]:
  mu=nextret.groupby(slot).transform(lambda x:x.shift(1).rolling(window,min_periods=window).mean())
  sdslot=nextret.groupby(slot).transform(lambda x:x.shift(1).rolling(window,min_periods=window).std())
  score=mu/(sdslot/np.sqrt(window)).replace(0,np.nan)
  for threshold in [1.5,2.0]:
   signals[f'Seasonal_{window}_{threshold}']=signal(score>threshold,score< -threshold)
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
     if cost==.42 and not diag:candidates[name]=(js,ends,gross,mask,sl,cost)
r=pd.DataFrame(rows);r.to_csv(out/'ranking.csv',index=False)
print('SCREEN_PASS',len(r[(r.cost==.42)&(~r.diagnostic)&(r.oos_net>0)&(r.wr>.6)&(r.pf>=1.3)&(r.dd<=.15)&(r.monthly>=15)&(r.monthly<=20)&(r.oos_trades>=300)]),flush=True)
eligible=r[r.name.isin(candidates)&(r.is_trades>=100)].sort_values('is_net',ascending=False).head(20)
print('TOTAL',len(r),flush=True);print(eligible.to_string(index=False),flush=True)
wf=[];mc=[];extra=[]
# rolling selection on prior 3 years, next year untouched for that fold
for y in range(2009,2023):
 if not candidates:break
 train={k:sim(*v,bounds[y-3],bounds[y]) for k,v in candidates.items()}
 valid=[k for k,v in train.items() if v[0]>=100]
 if not valid:continue
 name=max(valid,key=lambda k:train[k][2])
 z=sim(*candidates[name],bounds[y],bounds[y+1]);wf.append(dict(year=y,name=name,net=z[2]-250,trades=z[0]))
pd.DataFrame(wf).to_csv(out/'walk_forward.csv',index=False)
for name in eligible.name:
 args=candidates[name];e=sim(*args,bounds[2023],len(d));extra.append(dict(name=name,net=e[2]-250,trades=e[0],wr=e[1]/e[0] if e[0] else 0));z=sim(*args,0,bounds[2023]);led=z[-1];t=pd.DataFrame(led,columns=['exit_index','pnl','equity']);t['date']=d.index[t.exit_index.astype(int)];t.to_csv(out/f'{name}_ledger.csv',index=False)
 daily=t.groupby(t.date.dt.normalize()).pnl.sum().reindex(pd.date_range('2006-01-01','2022-12-31',tz='UTC'),fill_value=0)
 for freq,label in [('D','daily'),('ME','monthly'),('YE','yearly')]:
  p=daily.resample(freq).sum();p.to_csv(out/f'{name}_{label}.csv');fig,ax=plt.subplots(figsize=(12,4));(250+p.cumsum()).plot(ax=ax) if label=='daily' else ax.bar(p.index,p.values,width=20 if label=='monthly' else 250);ax.set_title(name+' '+label);fig.tight_layout();fig.savefig(out/f'{name}_{label}.png');plt.close(fig)
 # block bootstrap OOS daily realized returns, conditional on observed execution
 b=sim(*args,bounds[2016],bounds[2023]);v=b[-1];ret=v[:,1]/(v[:,2]-v[:,1]);final=[];draw=[]
 if len(ret):
  for _ in range(1000):
   starts=rng.integers(0,len(ret),size=(len(ret)+9)//10);sample=ret[(starts[:,None]+np.arange(10))%len(ret)].ravel()[:len(ret)];eq=250*np.cumprod(1+sample);peak=np.maximum.accumulate(np.r_[250,eq])[1:];final.append(eq[-1]);draw.append(np.max(1-eq/peak))
  mc.append(dict(name=name,p05=np.quantile(final,.05),median=np.median(final),dd95=np.quantile(draw,.95)))
  fig,ax=plt.subplots();ax.hist(final,bins=np.linspace(min(final)-0.01,max(final)+0.01,31));ax.set_title(name+' bootstrap final equity');fig.savefig(out/f'{name}_mc.png');plt.close(fig)
pd.DataFrame(extra).to_csv(out/'additional_2023_2025.csv',index=False)
pd.DataFrame(mc).to_csv(out/'monte_carlo.csv',index=False)
print('WF',wf,flush=True);print('MC',mc,flush=True)
