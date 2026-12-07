"""Non-overlapping hourly opportunity study, fixed one-ounce diagnostic, then causal portfolio."""
from mb_discovery import *
from itertools import product
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z: raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 t=pd.DatetimeIndex(raw.time); o,h,l,c=[raw[k].to_numpy() for k in ['open','high','low','close']]
 m,_=aggregate(raw,5);m=m.set_index('timestamp')
 atr=(m.high-m.low).rolling(24).mean().shift()
 momentum=np.sign(m.close-m.close.shift(12))
 regime=atr>atr.rolling(288).median().shift()
 rows=[]
 for stamp in m.index[(m.index.minute==0)&(m.index.hour>=6)&(m.index.hour<18)]:
  i=t.searchsorted(stamp)
  if i+59>=len(t) or t[i]!=stamp or t[i+59]!=stamp+pd.Timedelta(minutes=59):continue
  if not np.isfinite(atr.loc[stamp]) or not np.isfinite(momentum.loc[stamp]):continue
  for side,rr,cost in product([1,-1],[1.5,2],[.4,.8]):
   entry=o[i]+side*cost/2; dist=1.0; target=entry+side*rr*dist; stop=entry-side*dist
   highs=h[i:i+60]-side*cost/2;lows=l[i:i+60]-side*cost/2
   sl=np.flatnonzero(lows<=stop if side==1 else highs>=stop);tp=np.flatnonzero(highs>=target if side==1 else lows<=target)
   a=sl[0] if len(sl) else 60;b=tp[0] if len(tp) else 60
   if a<=b and a<60: j=a; ex=min(stop,o[i+j]-cost/2) if side==1 else max(stop,o[i+j]+cost/2);reason='SL'
   elif b<60:j=b;ex=target;reason='TP'
   else:j=59;ex=c[i+j]-side*cost/2;reason='TIME'
   rows.append((stamp,stamp.year,stamp.hour,side,rr,cost,int(momentum.loc[stamp]),int(regime.loc[stamp]),float(atr.loc[stamp]),float(max(highs-entry) if side==1 else max(entry-lows)),float(max(entry-lows) if side==1 else max(highs-entry)),side*(ex-entry),reason,entry,ex))
 d=pd.DataFrame(rows,columns=['time','year','hour','side','rr','cost','momentum','regime','atr','mfe','mae','pnl','reason','entry','exit'])
 out=Path('mb21_26_out');out.mkdir(exist_ok=True)
 d['aligned']=d.side==d.momentum;d['phase']=np.where(d.year<=2023,'IS','OOS')
 d['tp']=d.reason=='TP'
 g=d.groupby(['phase','rr','cost','hour','side','aligned','regime']).agg(n=('pnl','size'),mean=('pnl','mean'),tp_rate=('tp','mean'),mfe=('mfe','mean'),mae=('mae','mean')).reset_index()
 g.to_csv(out/'opportunity.csv',index=False)
 # Unique hourly slot per portfolio; fixed rules or training-only best cell (min 100 samples).
 results=[]; journals=[]
 for rr,cost in product([1.5,2],[.4,.8]):
  z=d[(d.rr==rr)&(d.cost==cost)]
  train=g[(g.phase=='IS')&(g.rr==rr)&(g.cost==cost)&(g.n>=100)].sort_values('mean',ascending=False)
  best=train.iloc[0]
  rules={'MB23_momentum':z.aligned,'MB24_time':(z.hour==best.hour)&(z.side==best.side),'MB25_reversal':(~z.aligned)&(z.regime==1),'MB26_regime':(z.hour==best.hour)&(z.side==best.side)&(z.aligned==best.aligned)&(z.regime==best.regime)}
  for key,mask in rules.items():
   for phase in ['IS','OOS']:
    q=z[mask&(z.phase==phase)].sort_values(['time','side']).drop_duplicates('time')
    bal=250.;p=[];blocked=0
    for a in q.itertuples():
     lot=np.floor(bal*.005/1.0+1e-10)*.01 # dist 1 USD, contract 100 oz
     if lot<.01 or a.entry*lot>bal:blocked+=1;continue
     pnl=a.pnl*lot*100;bal+=pnl;p.append(pnl);journals.append((key,rr,cost,phase,a.time,a.side,lot,pnl,bal,a.reason))
    results.append(dict(strategy=key,rr=rr,cost=cost,phase=phase,**metrics(p),blocked=blocked,selected_hour=int(best.hour),selected_side=int(best.side),selected_aligned=bool(best.aligned),selected_regime=int(best.regime)))
 pd.DataFrame(results).to_csv(out/'summary.csv',index=False)
 pd.DataFrame(journals,columns=['strategy','rr','cost','phase','time','side','lot','pnl','balance','reason']).to_csv(out/'journal.csv',index=False)
 a=d.groupby(['phase','rr','cost']).agg(n=('pnl','size'),tp=('tp','mean'),mean=('pnl','mean'),mfe=('mfe','mean'),mae=('mae','mean'));a.to_csv(out/'baseline.csv');print(a);print(pd.DataFrame(results).round(3).to_string(index=False))
if __name__=='__main__':main()
