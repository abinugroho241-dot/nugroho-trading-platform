import glob,pathlib,itertools
import numpy as np,pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from numba import njit
out=pathlib.Path('/tmp/global_audit_v4');out.mkdir(exist_ok=True)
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


days=pd.date_range('2016-01-01','2022-12-31',tz='UTC')
bounds={y:d.index.searchsorted(pd.Timestamp(f'{y}-01-01',tz='UTC')) for y in range(2006,2027)}
names=[]; columns=[]; diagnostics=[]
rng_mc=np.random.default_rng(20261206)
@njit
def mc_replay(js,ends,gross,sl,cost,ix,diag):
 eq=250.;peak=eq;dd=0.;blocked=0;last=-1
 previous=-1
 for k in ix:
  if k<=previous:last=-1
  previous=k
  if js[k]<=last:continue
  oz=min(int(max(eq,0)*.01/(sl+cost)),int(max(eq,0)*100/o[js[k]]))
  if diag:oz=max(eq,0)*.01/(sl+cost)
  if oz<=0:blocked+=1;continue
  last=ends[k]
  eq+=(gross[k]-cost)*oz;peak=max(peak,eq);dd=max(dd,1-eq/peak)
 return eq,dd,blocked

def collect(name,js,ends,gross,mask,sl,cost,diag=False):
 b=sim(js,ends,gross,mask,sl,cost,bounds[2016],bounds[2023],diag)
 v=b[-1]; x=np.zeros(len(days))
 if len(v):
  t=pd.Series(v[:,1]/(v[:,2]-v[:,1]),index=d.index[v[:,0].astype(int)].normalize())
  x=t.groupby(level=0).apply(lambda q:np.prod(1+q)-1).reindex(days,fill_value=0).to_numpy()
 names.append(name);columns.append(x)
 ids=list(np.flatnonzero(mask&(js>=bounds[2016])&(ends<bounds[2023])))
 ids=np.asarray(ids,dtype=np.int64)
 row=dict(name=name,diagnostic=diag,trades=b[0],blocked=b[6],net=b[2]-250,opportunities=len(ids),all_opportunities=int(np.count_nonzero(mask&(js>=bounds[2016])&(ends<bounds[2023]))),wins=b[1],pf=b[4]/b[5] if b[5]>0 else np.nan,closed_dd=b[3],min_risk_capital=100*(sl+cost))
 if len(ids) and not diag:
  vals=[];m=len(ids);block=min(10,max(1,m//3))
  for _ in range(1000):
   ix=ids[((rng_mc.integers(0,m,size=(m+block-1)//block)[:,None]+np.arange(block))%m).ravel()[:m]]
   vals.append(mc_replay(js,ends,gross,sl,cost,ix,False))
  v=np.asarray(vals);row.update(mc_p05=np.quantile(v[:,0],.05),mc_median=np.median(v[:,0]),mc_dd95=np.quantile(v[:,1],.95),mc_blocked=np.median(v[:,2]))
 diagnostics.append(row)
for tf in [1,5,15]:
 m=d.resample(f'{tf}min').agg({'open':'first','high':'max','low':'min','close':'last','timestamp':'count'});m=m[m.timestamp==tf];m=m.join(prev.rename(columns={'high':'ph','low':'pl'}),on=m.index.normalize())
 buy=(m.low<m.pl)&(m.close>m.pl);sell=(m.high>m.ph)&(m.close<m.ph)
 sig=np.where(buy&~sell,1,np.where(sell&~buy,-1,0))
 # causal proxies, not canonical discretionary ICT definitions
 hi=m.high.shift(1).rolling(10).max();lo=m.low.shift(1).rolling(10).min()
 bos=np.where(m.close>hi,1,np.where(m.close<lo,-1,0));prior=pd.Series(np.where(bos!=0,bos,np.nan),index=m.index).ffill().shift(1).fillna(0).to_numpy()
 cho=np.where((bos!=0)&(bos==-prior),bos,0)
 fvg=np.where(m.low>m.high.shift(2),1,np.where(m.high<m.low.shift(2),-1,0))
 trend=np.where(m.close>m.close.ewm(span=200,adjust=False).mean(),1,-1)
 ii=np.flatnonzero(sig);t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);valid=(js>=0)&(t.normalize()==m.index[ii].normalize());ii=ii[valid];js=js[valid];t=t[valid]
 london=t.tz_convert('Europe/London').hour;ny=t.tz_convert('America/New_York').hour
 for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
  dirs=sig[ii]*flip;ends,gross=outcomes(js,dirs,sl,sl*rr)
  masks={'none':np.ones(len(ii),dtype=bool),'BOS':bos[ii]==dirs,'CHoCH':cho[ii]==dirs,'FVG':fvg[ii]==dirs,'EMA200':trend[ii]==dirs,'London':(london>=8)&(london<12),'NY':(ny>=8)&(ny<12)}
  masks['EMA_London']=masks['EMA200']&masks['London'];masks['EMA_NY']=masks['EMA200']&masks['NY']
  for filt,mask in masks.items():
   for cost in [.1,.25,.42,.63]:
    name=f'M{tf}_{flip}_{sl}_{rr}_{filt}_{cost}'
    collect('stage2_'+name,js,ends,gross,mask,sl,cost)
    if filt=='none' and sl==.5 and cost==.42:collect('stage1_reconstructed_'+name,js,ends,gross,mask,sl,cost)
for tf in [5,15]:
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
 signals={'ORB':signal(m.close>hi,m.close<lo),'MR':signal(z< -2,z>2),'VWAP_proxy':signal((m.close>vwap)&(m.close.shift(1)<=vwap.shift(1)),(m.close<vwap)&(m.close.shift(1)>=vwap.shift(1))),'Momentum':signal((mom>.001)&(m.close>ema),(mom<-.001)&(m.close<ema)),'Structure':signal(m.close>ph,m.close<pl),'Sweep':signal((m.low<m.pl)&(m.close>m.pl),(m.high>m.ph)&(m.close<m.ph))}
 for family,sig in signals.items():
  ii=np.flatnonzero((sig!=0)&session);ii=ii[~pd.Index(ny.normalize()[ii]).duplicated()];t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);ok=js>=0;js=js[ok];dirs=sig[ii[ok]]
  for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
   ends,gross=outcomes(js,dirs*flip,sl,sl*rr);mask=np.ones(len(js),dtype=np.bool_)
   for cost in [.1,.42,.63]:
    for diag in [False,True]:
     name=f'{family}_M{tf}_{flip}_{sl}_{rr}_{cost}_{diag}'
     collect('stage3_audited_'+name,js,ends,gross,mask,sl,cost,diag)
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
 signals={'RSI_reentry':signal((rsi.shift()<30)&(rsi>=30),(rsi.shift()>70)&(rsi<=70)),'Bollinger_reentry':signal((z.shift()<-2)&(z>=-2),(z.shift()>2)&(z<=2)),'MACD_trend':signal((macd>ms)&(macd.shift()<=ms.shift())&(m.close>ema200),(macd<ms)&(macd.shift()>=ms.shift())&(m.close<ema200)),'Keltner_reentry':signal((m.close.shift()< (ema-2*atr).shift())&(m.close>=ema-2*atr),(m.close.shift()>(ema+2*atr).shift())&(m.close<=ema+2*atr)),'Donchian_trend':signal((m.close>ph)&(m.close>ema200),(m.close<pl)&(m.close<ema200)),'Failed_breakout':signal((m.low<pl)&(m.close>pl),(m.high>ph)&(m.close<ph))}
 for family,sig in signals.items():
  ii=np.flatnonzero((sig!=0)&session);t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);ok=js>=0;js=js[ok];dirs=sig[ii[ok]]
  for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
   ends,gross=outcomes(js,dirs*flip,sl,sl*rr);mask=np.ones(len(js),dtype=np.bool_)
   for cost in [.1,.42,.63]:
    for diag in [False,True]:
     name=f'{family}_M{tf}_{flip}_{sl}_{rr}_{cost}_{diag}'
     collect('stage4_audited_'+name,js,ends,gross,mask,sl,cost,diag)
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
 signals={'Trend_pullback':signal((m.close>ema)&(m.close.shift()<=ema.shift())&(slope>0),(m.close<ema)&(m.close.shift()>=ema.shift())&(slope<0)),'Compression_break':signal((m.close>ph)&(vol.shift()<.8),(m.close<pl)&(vol.shift()<.8)),'Volatility_reversal':signal((z.shift()<-2)&(z>=-2)&(vol>1.2),(z.shift()>2)&(z<=2)&(vol>1.2)),'RSI_trend_pullback':signal((rsi.shift()<40)&(rsi>=40)&(slope>0),(rsi.shift()>60)&(rsi<=60)&(slope<0)),'Inside_bar_break':signal((m.high.shift(1)<m.high.shift(2))&(m.low.shift(1)>m.low.shift(2))&(m.close>m.high.shift(2)),(m.high.shift(1)<m.high.shift(2))&(m.low.shift(1)>m.low.shift(2))&(m.close<m.low.shift(2))),'VWAP_trend_pullback':signal((m.close>vwap)&(m.close.shift()<=vwap.shift())&(slope>0),(m.close<vwap)&(m.close.shift()>=vwap.shift())&(slope<0))}
 for family,sig in signals.items():
  ii=np.flatnonzero((sig!=0)&session);t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);ok=js>=0;js=js[ok];dirs=sig[ii[ok]]
  for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
   ends,gross=outcomes(js,dirs*flip,sl,sl*rr);mask=np.ones(len(js),dtype=np.bool_)
   for cost in [.1,.42,.63]:
    for diag in [False,True]:
     name=f'{family}_M{tf}_{flip}_{sl}_{rr}_{cost}_{diag}'
     collect('stage5_'+name,js,ends,gross,mask,sl,cost,diag)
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
 signals={'Sweep_trend':signal((m.low<ll)&(m.close>ll)&(slope>0),(m.high>hh)&(m.close<hh)&(slope<0)),'Engulf_trend':signal((body>0)&(body.shift()<0)&(m.close>m.open.shift())&(m.open<=m.close.shift())&(slope>0),(body<0)&(body.shift()>0)&(m.close<m.open.shift())&(m.open>=m.close.shift())&(slope<0)),'Wick_rejection':signal(((np.minimum(m.open,m.close)-m.low)/ran>.6)&(body>0),((m.high-np.maximum(m.open,m.close))/ran>.6)&(body<0)),'Trend_acceleration':signal((mom>.001)&(mom.shift()<=.001)&(slope>0),(mom<-.001)&(mom.shift()>=-.001)&(slope<0)),'Range_reclaim':signal((m.low<pl)&(m.close>pl)&(vol>1),(m.high>ph)&(m.close<ph)&(vol>1)),'EMA_cross_regime':signal((fast>slow)&(fast.shift()<=slow.shift())&(vol>1),(fast<slow)&(fast.shift()>=slow.shift())&(vol>1))}
 for family,sig in signals.items():
  ii=np.flatnonzero((sig!=0)&session);t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);ok=js>=0;js=js[ok];dirs=sig[ii[ok]]
  for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
   ends,gross=outcomes(js,dirs*flip,sl,sl*rr);mask=np.ones(len(js),dtype=np.bool_)
   for cost in [.1,.42,.63]:
    for diag in [False,True]:
     name=f'{family}_M{tf}_{flip}_{sl}_{rr}_{cost}_{diag}'
     collect('stage6_fixed_'+name,js,ends,gross,mask,sl,cost,diag)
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
 signals={'Autocorr_momentum':signal((ac>.15)&(mom>.001),(ac>.15)&(mom<-.001)),'Autocorr_reversal':signal((ac<-.15)&(z<-1.5),(ac<-.15)&(z>1.5)),'Range40_break':signal(m.close>rangehi,m.close<rangelo),'Trend_RSI50':signal((rsi>50)&(rsi.shift()<=50)&(slope>0),(rsi<50)&(rsi.shift()>=50)&(slope<0)),'Volatility_trend':signal((vol>1.5)&(mom>.001)&(slope>0),(vol>1.5)&(mom<-.001)&(slope<0)),'Double_reclaim':signal((m.low<ll)&(m.close>ll)&(rsi<40),(m.high>hh)&(m.close<hh)&(rsi>60))}
 for family,sig in signals.items():
  ii=np.flatnonzero((sig!=0)&session);t=m.index[ii]+pd.Timedelta(minutes=tf);js=d.index.get_indexer(t);ok=js>=0;js=js[ok];dirs=sig[ii[ok]]
  for flip,sl,rr in itertools.product([1,-1],[.5,1,1.5,2,2.5,3],[1.5,2]):
   ends,gross=outcomes(js,dirs*flip,sl,sl*rr);mask=np.ones(len(js),dtype=np.bool_)
   for cost in [.1,.42,.63]:
    for diag in [False,True]:
     name=f'{family}_M{tf}_{flip}_{sl}_{rr}_{cost}_{diag}'
     collect('stage7_'+name,js,ends,gross,mask,sl,cost,diag)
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
     collect('stage8_'+name,js,ends,gross,mask,sl,cost,diag)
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
     collect('stage9_'+name,js,ends,gross,mask,sl,cost,diag)

from scipy.stats import norm,skew,kurtosis
X=np.array(columns).T; n,k=X.shape; mu=X.mean(0); sd=X.std(0,ddof=1); sr=np.divide(mu,sd,out=np.zeros(k),where=sd>0)
# Synchronized circular block bootstrap via observation counts, avoiding giant repeated matrices.
rng=np.random.default_rng(20261205); results=[]
for block in [10,20,60]:
 W=np.zeros((1000,n))
 for i in range(1000):
  ix=((rng.integers(0,n,size=(n+block-1)//block)[:,None]+np.arange(block))%n).ravel()[:n]
  W[i]=np.bincount(ix,minlength=n)/n
 boot=(W@X-mu)*np.sqrt(n); obs=mu*np.sqrt(n); maxima=boot.max(1)
 results.append(dict(block=block,p=(1+(maxima>=obs.max()).sum())/1001,observed=obs.max(),candidates=k))
 if block==20: adjusted=(1+(maxima[:,None]>=obs).sum(0))/1001
ref=sr.std(ddof=1)*(.4227843351*norm.ppf(1-1/k)+.5772156649*norm.ppf(1-1/(k*np.e)))
sk=skew(X,axis=0);ku=kurtosis(X,axis=0,fisher=False);den=1-sk*sr+(ku-1)*sr**2/4
dsr=norm.cdf((sr-ref)*np.sqrt(n-1)/np.sqrt(np.where(den>0,den,np.nan)))
pd.DataFrame(dict(name=names,mean=mu,sharpe=sr*np.sqrt(365),dsr=dsr,adjusted_p=adjusted)).to_csv(out/'global_candidates.csv',index=False)
pd.DataFrame(results).to_csv(out/'white_rc.csv',index=False)
print('GLOBAL',results,flush=True)

import hashlib
z=X-mu
hac=np.mean(z*z,axis=0)
for lag in range(1,21):
 hac+=2*(1-lag/21)*np.mean(z[lag:]*z[:-lag],axis=0)
hac_sr=np.divide(mu,np.sqrt(np.maximum(hac,0)),out=np.full(k,np.nan),where=hac>0)*np.sqrt(365)
hashes=[hashlib.sha256(np.ascontiguousarray(X[:,i]).tobytes()).hexdigest() for i in range(k)]
q=pd.DataFrame(diagnostics);q['return_hash']=hashes;q['duplicate_return']=q.return_hash.duplicated(keep=False);q['duplicate_name']=q.name.duplicated(keep=False);q['hac_sharpe']=hac_sr;q['adjusted_p']=adjusted;q['dsr_iid_approx']=dsr
q['stage']=q.name.str.split('_').str[0].replace({'sweep':'stage2'})
q.to_csv(out/'global_diagnostics.csv',index=False)
q.groupby('stage').agg(configurations=('name','size'),unique_names=('name','nunique'),unique_returns=('return_hash','nunique'),active=('trades',lambda x:(x>0).sum())).to_csv(out/'coverage.csv')
print('COVERAGE',len(q),q.name.nunique(),q.return_hash.nunique(),flush=True)
fig,ax=plt.subplots();ax.hist(hac_sr[np.isfinite(hac_sr)],bins=40);ax.set_title('HAC Sharpe distribution');fig.savefig(out/'hac_sharpe.png');plt.close(fig)

# Separate executable standard-cost family; deduplicate identical return paths.
eligible=(~q.diagnostic)&q.name.str.contains(r'_0\.42(?:_|$)',regex=True)&(q.trades>0)
ids=np.flatnonzero(eligible & ~q.loc[eligible,'return_hash'].duplicated().reindex(q.index,fill_value=False))
Y=X[:,ids]; m=Y.mean(0); n=len(Y); Z=Y-m
lr=np.mean(Z*Z,axis=0)
for lag in range(1,21): lr+=2*(1-lag/21)*np.mean(Z[lag:]*Z[:-lag],axis=0)
valid=lr>0; ids=ids[valid]; Y=Y[:,valid]; m=m[valid]; lr=lr[valid]
obs=m*np.sqrt(n/lr); rows=[]
for block in [10,20,60]:
 W=np.zeros((1000,n))
 for i in range(1000):
  ix=((rng.integers(0,n,size=(n+block-1)//block)[:,None]+np.arange(block))%n).ravel()[:n]
  W[i]=np.bincount(ix,minlength=n)/n
 maxima=((W@Y-m)*np.sqrt(n/lr)).max(1)
 adj=(1+(maxima[:,None]>=obs).sum(0))/1001
 rows.append(dict(block=block,p=(1+(maxima>=obs.max()).sum())/1001,unique_active=len(ids)))
 if block==20:
  q.loc[ids,'standard_cost_adjusted_p']=adj
  q.loc[ids,'hac_t']=obs
pd.DataFrame(rows).to_csv(out/'standard_cost_studentized_bootstrap.csv',index=False)
q.to_csv(out/'global_diagnostics.csv',index=False)
print('STANDARD_COST',rows,flush=True)

# V4: HAC delta-method standard error of the daily Sharpe ratio.
# This is an explicitly approximate serial-adjusted DSR, not an independent holdout.
# Keep all searched paths in the reference family; report lag sensitivity.
serial_rows=[]
for lagmax in (5,20,60):
 for start in range(0,k,128):
  stop=min(start+128,k)
  A=X[:,start:stop]; mean=A.mean(0); centered=A-mean
  sigma=np.sqrt(np.mean(centered**2,axis=0))
  safe=np.where(sigma>0,sigma,np.nan)
  ratio=mean/safe
  influence=centered/safe-ratio*((centered/safe)**2-1)/2
  variance=np.mean(influence**2,axis=0)
  for lag in range(1,lagmax+1):
   variance+=2*(1-lag/(lagmax+1))*np.mean(influence[lag:]*influence[:-lag],axis=0)
  se=np.sqrt(np.where(variance>0,variance,np.nan)/n)
  probability=norm.cdf((ratio-ref)/se)
  for j in range(stop-start):
   serial_rows.append(dict(name=names[start+j],lag=lagmax,sharpe_daily=ratio[j],reference_daily=ref,se_hac=se[j],dsr_serial_approx=probability[j]))
pd.DataFrame(serial_rows).to_csv(out/'dsr_serial_sensitivity.csv',index=False)
q['win_rate']=q.wins/q.trades.replace(0,np.nan)
q['entries_per_month']=q.trades/84
q['screen_pass']=eligible & (q.trades>=300) & (q.net>0) & (q.pf>=1.3) & (q.win_rate>.6) & (q.closed_dd<=.15) & (q.hac_sharpe>=1) & (q.entries_per_month>=15) & (q.entries_per_month<=20)
q.to_csv(out/'global_diagnostics.csv',index=False)
import json
(out/'audit_gate.json').write_text(json.dumps(dict(screen_pass=int(q.screen_pass.sum()),configurations=len(q),audit_complete=False,blockers=['stage1 exact reproduction not established','broker bid/ask and margin unverified','independent holdout unverified','legacy MC prefilters overlap; not certification','intratrade drawdown absent','walk-forward and parameter stability not certified'],dsr_method='HAC delta-method approximation; reference uses all searched paths'),indent=2))
print('V4_SCREEN_PASS',int(q.screen_pass.sum()),flush=True)

import re
groups={}
for j,name in enumerate(names):
 match=re.match(r'(.+_M\d+_-?1_)([\d.]+)_([\d.]+)(_.+)',name)
 if match:
  a,sl,rr,b=match.groups();groups.setdefault((a,b),[]).append((j,float(sl),float(rr)))
st=[]
for group in groups.values():
 for j,sl,rr in group:
  near=[i for i,x,y in group if (abs(x-sl)==.5 and y==rr) or (x==sl and y!=rr)]
  if near:st.append((names[j],len(near),float(np.mean(q.net.iloc[near]>0)),float(q.net.iloc[near].median())))
pd.DataFrame(st,columns=['name','neighbors','positive_fraction','median_net']).to_csv(out/'parameter_neighbors.csv',index=False)
print('NEIGHBOR_ROWS',len(st),flush=True)
