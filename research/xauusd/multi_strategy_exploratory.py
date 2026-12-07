import pandas as pd,numpy as np,zipfile,hashlib,json
from pathlib import Path
z=Path('source.zip');assert hashlib.sha256(z.read_bytes()).hexdigest()=='ef24df726a5bf132f2e481bbb2b68a0a2fc446399a4129607ada50f1252dc2c8'
out=Path('multi_results');out.mkdir(exist_ok=True)
def load(tf):
 b=pd.read_csv(zipfile.ZipFile(z).open(f'xauusd_{tf}.csv'));b.index=pd.to_datetime(b.pop('time'),utc=True);b=b.loc[:'2025-12-31'];assert b.index.is_unique and b.index.is_monotonic_increasing and (b.high>=b[['open','close','low']].max(axis=1)).all() and (b.low<=b[['open','close','high']].min(axis=1)).all();return b
b=load('m5'); h=load('h1'); m=load('m15'); c=b.close; o=b.open
def align(s,minutes):
 s=s.copy();s.index+=pd.Timedelta(minutes=minutes);return s.reindex(b.index+pd.Timedelta(minutes=5),method='ffill').set_axis(b.index)
def direction(x,y):return np.sign(x-y)
trend=align(direction(h.close.ewm(span=20).mean(),h.close.ewm(span=50).mean()),60)
momentum=align(direction(m.close,m.close.shift(3)),15)
tr=pd.concat([b.high-b.low,(b.high-c.shift()).abs(),(b.low-c.shift()).abs()],axis=1).max(axis=1);atr=tr.rolling(14).mean()
def cross(a,d):return pd.Series(np.where((a>d)&(a.shift()<=d.shift()),1,np.where((a<d)&(a.shift()>=d.shift()),-1,0)),index=b.index)
def breakout(hi,lo):return pd.Series(np.where((c>hi)&(c.shift()<=hi.shift()),1,np.where((c<lo)&(c.shift()>=lo.shift()),-1,0)),index=b.index)
def session(tz,start,end,finish):
 local=b.index.tz_convert(tz); minute=local.hour*60+local.minute;day=local.date
 mask=(minute>=start)&(minute<end)
 hi=b.high.where(mask).groupby(day).transform('max').where(minute>=end);lo=b.low.where(mask).groupby(day).transform('min').where(minute>=end)
 return breakout(hi,lo).where((minute>=end)&(minute<finish),0)
signals={}
for n in [15,30,60]:signals[f'BR02_{n}']=session('America/New_York',570,570+n,960)
signals['BR01']=session('Europe/London',0,420,720).where(lambda s:(s==trend)&(s==momentum),0)
for fast,slow in [(20,50),(50,200)]:
 trend2=align(direction(h.close.ewm(span=fast).mean(),h.close.ewm(span=slow).mean()),60)
 sig=cross(c,c.ewm(span=20).mean());signals[f'TF01_{fast}_{slow}']=sig.where((sig==trend2)&(sig==momentum),0)
mid=c.rolling(20).mean();sd=c.rolling(20).std();delta=c.diff();rsi=100-100/(1+delta.clip(lower=0).ewm(alpha=1/14).mean()/(-delta.clip(upper=0)).ewm(alpha=1/14).mean())
up=b.high.diff();dn=-b.low.diff();plus=100*up.where((up>dn)&(up>0),0).ewm(alpha=1/14).mean()/tr.ewm(alpha=1/14).mean();minus=100*dn.where((dn>up)&(dn>0),0).ewm(alpha=1/14).mean()/tr.ewm(alpha=1/14).mean();adx=(100*(plus-minus).abs()/(plus+minus)).ewm(alpha=1/14).mean()
signals['MR01']=pd.Series(np.where((c>mid-2*sd)&(c.shift()<= (mid-2*sd).shift())&(rsi.shift()<35),1,np.where((c<mid+2*sd)&(c.shift()>=(mid+2*sd).shift())&(rsi.shift()>65),-1,0)),index=b.index).where(adx<25,0)
for n in [20,40]:
 s=breakout(b.high.rolling(n).max().shift(),b.low.rolling(n).min().shift());signals[f'VB01_{n}']=s.where(atr>atr.rolling(50).mean(),0)
signals['Donchian']=breakout(b.high.rolling(20).max().shift(),b.low.rolling(20).min().shift())
signals['SMA']=cross(c.rolling(5).mean(),c.rolling(10).mean());signals['EMA']=cross(c.ewm(span=5).mean(),c.ewm(span=10).mean())
hi=align(h.high.rolling(20).max().shift(),60);lo=align(h.low.rolling(20).min().shift(),60)
s=breakout(hi,lo);recent=s.replace(0,np.nan).ffill(limit=6);signals['SR01']=pd.Series(np.where((recent==1)&(b.low<=hi)&(c>hi)&(momentum==1),1,np.where((recent==-1)&(b.high>=lo)&(c<lo)&(momentum==-1),-1,0)),index=b.index)
rows=b[['open','high','low','close']].to_numpy();times=b.index;av=atr.to_numpy()
def run(name,sig,rr,spread):
 eq=250.;pos=None;ledger=[];skip=0;curve=[];slip=.05;commission=.07
 for i,(o,h,l,c) in enumerate(rows):
  side=int(sig[i-1]) if i else 0
  if pos is None and side and np.isfinite(av[i-1]):
   entry=o+(spread if side==1 else 0)+side*slip;dist=av[i-1];oz=int(min(eq*.005/(dist+slip+commission),eq*100/entry))
   if oz>=1:pos=(side,entry,entry-side*dist,entry+side*dist*rr,oz,i)
   else:skip+=1
  if pos:
   d,e,stop,tp,oz,j=pos;shift=spread if d==-1 else 0;oo=o+shift;hh=h+shift;ll=l+shift
   hit=(ll<=stop if d==1 else hh>=stop);target=(hh>=tp if d==1 else ll<=tp)
   if hit or target or i-j>=12 or i==len(rows)-1:
    p=(min(oo,stop) if d==1 else max(oo,stop)) if hit else tp if target else c+shift
    pnl=(d*(p-d*slip-e)-commission)*oz;eq+=pnl;ledger.append((times[j],times[i],d,pnl,eq,oz));pos=None
  curve.append(eq if pos is None else eq+(pos[0]*(c+(spread if pos[0]==-1 else 0)-pos[1])-commission)*pos[4])
 t=pd.DataFrame(ledger,columns=['entry','exit','side','pnl','equity','oz']);p=t.pnl;daily=pd.Series(curve,index=times).resample('D').last().dropna();key=f'{name}_{rr}_{spread}';t.to_csv(out/(key+'_trades.csv'),index=False);daily.to_csv(out/(key+'_equity.csv'))
 def metrics(p):
  loss=-p[p<0].sum();return dict(n=len(p),net=float(p.sum()),wr=float((p>0).mean()*100) if len(p) else None,pf=float(p[p>0].sum()/loss) if loss else None)
 return dict(key=key,**metrics(p),oos=metrics(t.loc[t.exit>=pd.Timestamp('2023-01-01',tz='UTC'),'pnl']) if len(t) else metrics(p),dd=float((1-daily/daily.cummax()).max()*100),skipped=skip)
results=[]
for name,s in signals.items():
 for rr in [1.5,2]:
  for spread in [.32,.5,1.]:
   results.append(run(name,s.fillna(0).to_numpy(),rr,spread))
   print(results[-1],flush=True)
   (out/'results.json').write_text(json.dumps(results,indent=2))
