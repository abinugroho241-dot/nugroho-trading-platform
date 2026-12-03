import pathlib
import pandas as pd
import matplotlib.pyplot as plt
import numpy as np

root=pathlib.Path(__file__).parent/'results'
t=pd.read_csv(root/'ledger.csv'); t['date']=pd.to_datetime(t.exit_time,utc=True)
m=pd.read_csv(root/'monthly.csv',index_col=0); m.index=pd.PeriodIndex(m.index,freq='M').to_timestamp()
fig,ax=plt.subplots(3,1,figsize=(15,12),layout='constrained')
for name,g in t.groupby('strategy'):
    ax[0].plot(g.date,10000+g.net_usd.cumsum(),label=name)
ax[0].axhline(0,color='black',ls='--'); ax[0].set_title('Illustrative uncapped fixed-lot equity | XAUUSD M5 | USD 10,000 start'); ax[0].set_ylabel('USD'); ax[0].legend(); ax[0].grid(alpha=.25)
for name in m: ax[1].plot(m.index,m[name],label=name,alpha=.8)
ax[1].axhline(0,color='black'); ax[1].set_title('Monthly net profit (USD) | 0.10 lot | cost USD 4.20/trade'); ax[1].grid(alpha=.25)
m.groupby(m.index.year).sum().plot.bar(ax=ax[2]); ax[2].axhline(0,color='black'); ax[2].set_title('Annual net profit | partial 2004 and 2026'); ax[2].set_ylabel('USD'); ax[2].grid(axis='y',alpha=.25)
fig.savefig(root/'baseline_charts.png',dpi=150); plt.close(fig)
for name in m:
    x=m[name].to_frame('net'); x['year']=x.index.year; x['month']=x.index.month; z=x.pivot(index='year',columns='month',values='net').reindex(columns=range(1,13)); fig,ax=plt.subplots(figsize=(13,10),layout='constrained'); lim=max(abs(np.nanmin(z)),abs(np.nanmax(z))); im=ax.imshow(z,cmap='RdYlGn',vmin=-lim,vmax=lim,aspect='auto'); ax.set_xticks(range(12),['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']); ax.set_yticks(range(len(z)),z.index); ax.set_title(name+' | net monthly USD'); fig.colorbar(im,ax=ax); fig.savefig(root/(name+'_heatmap.png'),dpi=140); plt.close(fig)
