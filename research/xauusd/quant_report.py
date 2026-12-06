import pandas as pd,numpy as np,json,matplotlib.pyplot as plt
from pathlib import Path
P=Path('quant_final');D=pd.json_normalize(json.loads((P/'results.json').read_text()));assert len(D)==345 and D.key.is_unique
D.to_csv(P/'dashboard.csv',index=False)
time=pd.date_range('2021-01-01','2025-12-01',freq='MS',tz='UTC');M={};A={};side={};mc=[];rng=np.random.default_rng(42)
for k in D.key:
 t=pd.read_csv(P/(k+'_trades.csv'));t.exit=pd.to_datetime(t.exit,utc=True);t.entry=pd.to_datetime(t.entry,utc=True)
 M[k]=t.set_index('exit').pnl.resample('MS').sum().reindex(time,fill_value=0) if len(t) else pd.Series(0,index=time)
 A[k]=M[k].groupby(M[k].index.year).sum();side[k]={str(int(s)):dict(n=len(v),net=float(v.pnl.sum())) for s,v in t.groupby('side')}
 o=M[k].loc['2023':].to_numpy();idx=(rng.integers(0,len(o),size=(1000,12,1))+np.arange(3))%len(o);path=250+o[idx.reshape(1000,-1)].cumsum(axis=1);draw=1-path/np.maximum.accumulate(np.column_stack([np.full(1000,250),path]),axis=1)[:,1:];mc.append(dict(key=k,terminal_p05=float(np.quantile(path[:,-1],.05)),terminal_p50=float(np.median(path[:,-1])),terminal_p95=float(np.quantile(path[:,-1],.95)),dd_p95=float(np.quantile(draw.max(axis=1),.95)),positive_fraction=float(np.mean(path[:,-1]>250))))
pd.DataFrame(M).to_csv(P/'monthly.csv');pd.DataFrame(A).to_csv(P/'annual.csv');(P/'buy_sell.json').write_text(json.dumps(side));pd.DataFrame(mc).to_csv(P/'monthly_block_bootstrap.csv',index=False)
# Representative configuration fixed RR 2, spread .32, one per family (rank descriptive)
rep=D[D.key.str.endswith('_2_0.32')].copy();rep['family']=rep.key.str.split('_').str[0];rep=rep.sort_values('net',ascending=False).groupby('family',sort=False).head(1)
fig,ax=plt.subplots(2,1,figsize=(11,8),sharex=True)
for k in rep.key:
 d=pd.read_csv(P/(k+'_equity.csv'),index_col=0,parse_dates=True).iloc[:,0];ax[0].plot(d,label=k);ax[1].plot(100*(d/d.cummax()-1))
ax[0].set_ylabel('Equity USD');ax[1].set_ylabel('Drawdown %');ax[0].legend(fontsize=8);fig.tight_layout();fig.savefig(P/'equity_drawdown.png',dpi=140);plt.close(fig)
fig,ax=plt.subplots(figsize=(12,5));v=pd.DataFrame(M)[rep.key].T;im=ax.imshow(v,aspect='auto',cmap='RdYlGn');ax.set_yticks(range(len(v)),v.index,fontsize=7);ax.set_xticks(range(0,60,6),[str(x.date())[:7] for x in time[::6]],rotation=30);fig.colorbar(im,ax=ax,label='Realized P/L USD');fig.tight_layout();fig.savefig(P/'monthly_heatmap.png',dpi=140);plt.close(fig)
print(D.sort_values('net',ascending=False)[['key','n','net','wr','pf','dd','oos.n','oos.net','signal_n','signal_mean','signal_wr']].head(12).to_string(index=False));print(rep[['key','n','net','wr','pf','dd','oos.n','oos.net']].to_string(index=False));print('positive OOS',sum(D['oos.net']>0),'max trades',D['oos.n'].max())
