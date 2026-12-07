import glob,pathlib,itertools
import numpy as np,pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from numba import njit
out=pathlib.Path('/tmp/sweep_reverse_opt');out.mkdir(exist_ok=True)
files=sorted(f for f in glob.glob('/tmp/xau/**/*.csv',recursive=True) if 'XAUUSD_1m_' in f)
d=pd.concat([pd.read_csv(f,usecols=['timestamp','open','high','low','close']) for f in files],ignore_index=True).drop_duplicates('timestamp').sort_values('timestamp')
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
def sim(js,ends,gross,mask,sl,cost,start,finish,diag):
 eq=250.;peak=eq;dd=0.;last=-1;wins=0;gp=0.;gl=0.;n=0;blocked=0;ledger=np.zeros((len(js),3))
 for i in range(len(js)):
  j=js[i]
  if j<start or j>=finish or ends[i]>=finish or not mask[i] or j<=last:continue
  oz=min(int(max(eq,0)*.01/(sl+cost)),int(max(eq,0)*100/o[j]))
  if diag:oz=max(eq,0)*.01/(sl+cost)
  if oz<=0:blocked+=1;continue
  p=(gross[i]-cost)*oz;eq+=p;peak=max(peak,eq);dd=max(dd,(peak-eq)/peak);last=ends[i]
  ledger[n,0]=ends[i];ledger[n,1]=p;ledger[n,2]=eq;n+=1
  if p>0:wins+=1;gp+=p
  elif p<0:gl-=p
 return n,wins,eq,dd,gp,gl,blocked,ledger[:n]
rows=[]; best=[]; split=d.index.searchsorted(pd.Timestamp('2016-01-01',tz='UTC'))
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
 for flip,sl,rr in itertools.product([-1],[.5,.75,1,1.25,1.5],[1.5,2]):
  dirs=sig[ii]*flip;ends,gross=outcomes(js,dirs,sl,sl*rr)
  masks={'none':np.ones(len(ii),dtype=bool),'BOS':bos[ii]==dirs,'CHoCH':cho[ii]==dirs,'FVG':fvg[ii]==dirs,'EMA200':trend[ii]==dirs,'London':(london>=8)&(london<12),'NY':(ny>=8)&(ny<12)}
  masks['EMA_London']=masks['EMA200']&masks['London'];masks['EMA_NY']=masks['EMA200']&masks['NY']
  for filt,mask in masks.items():
   if filt not in ['none','NY','London']:continue
   for cost,diag in itertools.product([.42],[False,True]):
    name=f'M{tf}_{flip}_{sl}_{rr}_{filt}_{cost}_{diag}'
    n,w,eq,dd,gp,gl,b,led=sim(js,ends,gross,mask,sl,cost,0,len(d),diag)
    a=sim(js,ends,gross,mask,sl,cost,0,split,diag);z=sim(js,ends,gross,mask,sl,cost,split,len(d),diag)
    row=dict(name=name,diagnostic=diag,tf=tf,flip=flip,sl=sl,rr=rr,filter=filt,cost=cost,trades=n,wr=w/n if n else 0,net=eq-250,pf=gp/gl if gl else np.nan,dd=dd,blocked=b,entries_month=n/240,is_net=a[2]-250,oos_net=z[2]-250,oos_trades=z[0],oos_wr=z[1]/z[0] if z[0] else 0,oos_dd=z[3],oos_pf=z[4]/z[5] if z[5] else np.nan)
    rows.append(row)
    if cost==.42:
     best.append((a[2]-250,name,led.copy()));best.sort(key=lambda x:x[0],reverse=True);best=best[:180]
r=pd.DataFrame(rows);assert len(r)==180;r.to_csv(out/'ranking.csv',index=False)
print('TOTAL',len(r),'PASS',len(r[(~r.diagnostic)&(r.cost==.42)&(r.wr>.6)&(r.pf>=1.3)&(r.dd<=.15)&(r.entries_month>=15)&(r.entries_month<=20)&(r.oos_net>0)&(r.oos_trades>=300)]),flush=True)
for mode in [False,True]:
 print('MODE',mode,flush=True);print(r[r.diagnostic==mode].sort_values('is_net',ascending=False).head(10).to_string(index=False),flush=True)
for _,name,led in best:
 t=pd.DataFrame(led,columns=['exit_index','pnl','equity']);t['date']=d.index[t.exit_index.astype(int)];t.to_csv(out/f'{name}_ledger.csv',index=False)
 daily=t.groupby(t.date.dt.normalize()).pnl.sum().reindex(pd.date_range('2006-01-01','2025-12-31',tz='UTC'),fill_value=0)
 for freq,label in [('D','daily'),('ME','monthly'),('YE','yearly')]:
  p=daily.resample(freq).sum();p.to_csv(out/f'{name}_{label}.csv');fig,ax=plt.subplots(figsize=(12,4));(250+p.cumsum()).plot(ax=ax) if label=='daily' else ax.bar(p.index,p.values,width=20 if label=='monthly' else 250);ax.set_title(name+' '+label);ax.set_ylabel('USD');fig.tight_layout();fig.savefig(out/f'{name}_{label}.png');plt.close(fig)


