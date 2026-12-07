import pandas as pd
from pathlib import Path
import matplotlib.pyplot as plt
p=Path('mb_discovery_out')
rows=[]
for f in sorted(p.glob('MB*_*.csv')):
 if f.stem.endswith('journal'): continue
 parts=f.stem.split('_')
 if len(parts)!=3: continue
 name,rr,cost=parts
 d=pd.read_csv(f)
 for side,g in d.groupby('side'):
  fees=(g.lots*100*float(cost)).sum()
  net=g.pnl.sum()
  rows.append(dict(strategy=name,rr=float(rr),cost=float(cost),side=int(side),n=len(g),net=net,fees_proxy=fees,gross_same_path=net+fees,win_rate=100*(g.pnl>0).mean()))
a=pd.DataFrame(rows)
a.to_csv(p/'direction_cost_audit.csv',index=False)
b=a[(a.rr==2)&(a.cost==.4)].groupby('strategy')[['net','fees_proxy','gross_same_path']].sum()
print(b.round(2).to_string())
print(a[(a.rr==2)&(a.cost==.4)].pivot(index='strategy',columns='side',values='net').round(2))
fig,ax=plt.subplots(figsize=(10,5))
b[['gross_same_path','net']].plot.bar(ax=ax,color=['#487da5','#b74949'])
ax.axhline(0,color='black',lw=.8);ax.set_ylabel('USD');ax.set_title('MB02–10: same executed paths, RR 2, cost proxy $0.40/oz')
fig.tight_layout();fig.savefig(p/'direction_cost_audit.svg');fig.savefig(p/'direction_cost_audit.png')
