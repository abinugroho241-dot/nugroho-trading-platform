"""Exploratory price diagnostics: hourly nonoverlapping forward returns, day-cluster inference."""
from mb_discovery import *
from scipy.stats import t as student
from itertools import product
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z: raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 x=raw.set_index('time').open.reindex(pd.date_range('2021','2026',freq='h',tz='UTC',inclusive='left'))
 r=np.log(x/x.shift()); f=x.shift(-1)-x
 vol=r.rolling(24,min_periods=12).std(); med=vol.rolling(24*30,min_periods=240).median().shift()
 d=pd.DataFrame({'p':r,'f':f,'vol':vol,'med':med,'prev':x-x.shift(),'hour':x.index.hour},index=x.index)
 d=d[(d.hour>=6)&(d.hour<18)]
 out=Path('mb39_44_out');out.mkdir(exist_ok=True)
 rows=[];vrs=[]
 for year in range(2021,2026):
  a=r[r.index.year==year]
  for k in [2,4,8]:
   vrs.append(dict(year=year,k=k,vr=a.rolling(k).sum().var()/(k*a.var()),n=int(a.rolling(k).sum().count())))
 pd.DataFrame(vrs).to_csv(out/'variance.csv',index=False)
 # Fixed family, no OOS-driven selection; 24 hour directions and six conditional rules.
 rules={'MB40_momentum':np.sign(d.prev),'MB40_reversal':-np.sign(d.prev),'MB41_extreme_reversal':-np.sign(d.prev).where((d.p.abs()>2*d.vol)), 'MB42_highvol_momentum':np.sign(d.prev).where(d.vol>d.med),'MB42_lowvol_reversal':-np.sign(d.prev).where(d.vol<=d.med),'MB44_large_move_momentum':np.sign(d.prev).where(d.prev.abs()>2)}
 for h in range(6,18):
  for side in [1,-1]: rules[f'MB43_{h:02d}_{side}']=pd.Series(side,index=d.index).where(d.hour==h)
 for name,sig in rules.items():
  for phase,mask in [('IS',d.index.year<=2023),('OOS',d.index.year>=2024)]:
   a=(sig*d.f).where(sig.abs()==1).loc[mask].dropna()
   for cost in [.0,.4,.8]:
    y=a-cost; day=y.groupby(y.index.floor('D')).agg(['sum','count']);mu=y.mean();n=len(y);g=len(day)
    se=np.sqrt(g/(g-1)*((day['sum']-mu*day['count'])**2).sum())/n if g>1 else np.nan
    p=student.sf(mu/se,g-1) if se>0 else np.nan
    rows.append(dict(rule=name,phase=phase,cost=cost,n=n,mean=mu,win=(y>0).mean(),se=se,p=p,days=g))
 s=pd.DataFrame(rows);s['bonferroni']=np.minimum(1,s.p*len(rules)*3);s.to_csv(out/'edge.csv',index=False)
 print(s[(s.phase=='OOS')&(s.cost==.4)].sort_values('mean',ascending=False).head(10).to_string(index=False))
 print('PASS',s[(s.phase=='OOS')&(s.cost==.8)&(s.bonferroni<.05)&(s['mean']>0)])
 print(pd.DataFrame(vrs))
if __name__=='__main__':main()
