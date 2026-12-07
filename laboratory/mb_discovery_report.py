import pandas as pd, numpy as np
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from scipy.stats import ttest_1samp
p=Path('mb_discovery_out')
s=pd.read_csv(p/'summary.csv')
rows=[]; annual=[]; periods={x:[] for x in ['D','W','ME','YE']}; daily={}
for r in s.itertuples():
 key=f'{r.strategy}_{r.rr:g}_{r.cost:g}'
 # 2 written as int, 1.5 as float
 d=pd.read_csv(p/f'{key}.csv',parse_dates=['entry_time','exit_time'])
 x=d.set_index('exit_time').pnl.resample('D').sum().reindex(pd.date_range('2021-01-01','2025-12-31',tz='UTC'),fill_value=0)
 daily[key]=x
 for f in periods: periods[f].append(x.resample(f).sum().rename(key))
 o=d[d.entry_time.dt.year>=2024]
 # Two-sided Newey-West daily P/L test including inactivity; exploratory, multiplicity Bonferroni.
 v=x[x.index.year>=2024].to_numpy(); e=v-v.mean(); n=len(v); var=e@e/n
 for lag in range(1,11): var+=2*(1-lag/11)*(e[lag:]@e[:-lag])/n
 from scipy.stats import norm
 z=v.mean()/np.sqrt(var/n) if var>0 else 0
 # Block bootstrap trade records with lot recalculated from current balance, conditional on observed trades.
 rng=np.random.default_rng(42); ntr=len(o); finals=[]; draw=[]
 if ntr:
  data=o[['entry','risk_distance','lots','pnl']].to_numpy()
  for _ in range(1000):
   inds=((rng.integers(0,ntr,size=(ntr+9)//10)[:,None]+np.arange(10))%ntr).ravel()[:ntr]
   bal=250.; peak=bal; dd=0.
   for entry,dist,lots,pnl in data[inds]:
    lot=np.floor(bal*.005/(dist*100)/.01+1e-12)*.01
    if lot<.01 or entry*lot>bal: continue
    bal+=pnl/lots*lot;peak=max(peak,bal);dd=max(dd,1-bal/peak)
   finals.append(bal);draw.append(dd)
 rows.append(dict(key=key,oos_hac_z=z,bonferroni_p=min(1,36*2*norm.sf(abs(z))),mc_median=np.median(finals) if finals else np.nan,mc_dd_p95=np.quantile(draw,.95)*100 if draw else np.nan,mc_loss=np.mean(np.array(finals)<250) if finals else np.nan))
 for y in range(2021,2026):
  a=d[d.entry_time.dt.year==y]; annual.append(dict(key=key,year=y,n=len(a),net=a.pnl.sum()))
pd.DataFrame(rows).to_csv(p/'validation.csv',index=False);pd.DataFrame(annual).to_csv(p/'annual.csv',index=False)
for f,x in periods.items(): pd.concat(x,axis=1).to_csv(p/f'period_{f}.csv')
base=s[s.cost==.4]; fig,ax=plt.subplots(3,2,figsize=(14,10),layout='constrained')
for r in base[base.rr==2].itertuples():
 x=daily[f'{r.strategy}_2_0.4']; bal=250+x.cumsum()
 ax[0,0].plot(bal,label=r.strategy);ax[0,1].plot(100*(bal/bal.cummax().clip(lower=250)-1),label=r.strategy)
 for a,f in zip(ax.flat[2:],['D','W','ME','YE']): a.plot(x.resample(f).sum(),label=r.strategy,alpha=.7)
for a,t in zip(ax.flat,['Closed balance','Daily closed-balance drawdown (%)','Daily P/L','Weekly P/L','Monthly P/L','Annual P/L']):a.set_title(t);a.grid(alpha=.2);a.legend(fontsize=7,ncol=3)
fig.suptitle('MB02–10 | XAUUSD 2021–2025 | RR 1:2 | USD0.40/oz assumption');fig.savefig(p/'charts.svg');fig.savefig(p/'charts.png',dpi=120)
print(s.groupby('strategy').n.sum().sum()); print(pd.DataFrame(rows).sort_values('bonferroni_p').head())
