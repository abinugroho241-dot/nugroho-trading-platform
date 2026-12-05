import glob, pathlib, numpy as np, pandas as pd, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
out=pathlib.Path('/tmp/sweep');out.mkdir(exist_ok=True)
files=sorted(f for f in glob.glob('/tmp/xau/**/*.csv',recursive=True) if 'XAUUSD_1m_' in f)
d=pd.concat([pd.read_csv(f,usecols=['timestamp','open','high','low','close']) for f in files],ignore_index=True).drop_duplicates('timestamp').sort_values('timestamp')
d.index=pd.to_datetime(d.timestamp,unit='ms',utc=True)
d=d.loc['2006':'2025']; d=d[(d.low>0)&(d.high>=d[['open','close','low']].max(axis=1))&(d.low<=d[['open','close','high']].min(axis=1))]
days=d.index.normalize(); prev=d.groupby(days).agg({'high':'max','low':'min'}).shift(1)
rows=[]
for tf in [1,5,15]:
 m=d.resample(f'{tf}min').agg({'open':'first','high':'max','low':'min','close':'last','timestamp':'count'})
 m=m[m.timestamp==tf]; m=m.join(prev.rename(columns={'high':'ph','low':'pl'}),on=m.index.normalize())
 buy=(m.low<m.pl)&(m.close>m.pl); sell=(m.high>m.ph)&(m.close<m.ph)
 sig=np.where(buy&~sell,1,np.where(sell&~buy,-1,0))
 for flip in [1,-1]:
  for tp in [.75,1.0]:
   name=f'M{tf}_{"original" if flip==1 else "reverse"}_TP{tp}'
   equity=250.; trades=[]; last=-1
   # 1 pip = $0.01; minimum 0.01 lot = 1 oz; cost $0.42/oz
   for i in np.flatnonzero(sig):
    if i<=last or i+1>=len(m) or equity<=0: continue
    t=m.index[i]+pd.Timedelta(minutes=tf)
    if t not in d.index or t.normalize()!=m.index[i].normalize(): continue
    j=d.index.get_loc(t); direction=int(sig[i])*flip; entry=float(d.open.iloc[j])
    oz=int(equity*.01/.92)
    if oz<1: break
    # illustrative 1:100 leverage, no overnight positions
    oz=min(oz,int(equity*100/entry))
    if oz<1: continue
    end=d.index.searchsorted(t.normalize()+pd.Timedelta(days=1)); end=min(end,j+240)
    if end<=j: continue
    h=d.high.iloc[j:end].to_numpy(); l=d.low.iloc[j:end].to_numpy()
    stop=entry-direction*.5; target=entry+direction*tp
    sl=np.flatnonzero(l<=stop if direction==1 else h>=stop); win=np.flatnonzero(h>=target if direction==1 else l<=target)
    a=int(sl[0]) if len(sl) else end-j; b=int(win[0]) if len(win) else end-j
    k=min(a,b,end-j-1); op=float(d.open.iloc[j+k])
    if a<=b and a<end-j: exit_=min(stop,op) if direction==1 else max(stop,op)
    elif b<a and b<end-j: exit_=target
    else: exit_=float(d.close.iloc[j+k])
    pnl=(direction*(exit_-entry)-.42)*oz; equity+=pnl
    trades.append((t,d.index[j+k],direction,oz,pnl,equity))
    last=m.index.searchsorted(d.index[j+k],side='right')-1
   z=pd.DataFrame(trades,columns=['entry','exit','direction','oz','pnl','equity']);z.to_csv(out/f'{name}_trades.csv',index=False)
   daily=z.groupby(pd.to_datetime(z.exit,utc=True).dt.normalize()).pnl.sum().reindex(pd.date_range('2006-01-01','2025-12-31',tz='UTC'),fill_value=0)
   eq=250+daily.cumsum(); dd=(eq.cummax().clip(lower=250)-eq)/eq.cummax().clip(lower=250)
   for freq,label in [('D','daily'),('ME','monthly'),('YE','yearly')]:
    p=daily.resample(freq).sum();p.to_csv(out/f'{name}_{label}.csv')
    fig,ax=plt.subplots(figsize=(12,4)); (250+p.cumsum()).plot(ax=ax) if label=='daily' else p.plot.bar(ax=ax)
    ax.set_title(name+' '+label);ax.set_ylabel('USD');ax.tick_params(axis='x',labelbottom=label=='yearly');fig.tight_layout();fig.savefig(out/f'{name}_{label}.png');plt.close(fig)
   losses=-z.loc[z.pnl<0,'pnl'].sum(); rows.append(dict(strategy=name,trades=len(z),win_rate=float((z.pnl>0).mean()),net=float(z.pnl.sum()),pf=float(z.loc[z.pnl>0,'pnl'].sum()/losses) if losses else None,max_dd=float(dd.max()),monthly_entries=len(z)/240,final=equity))
pd.DataFrame(rows).to_csv(out/'metrics.csv',index=False);print(pd.DataFrame(rows).to_string(index=False),flush=True)
