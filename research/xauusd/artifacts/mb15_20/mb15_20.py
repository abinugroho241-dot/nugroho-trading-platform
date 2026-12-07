"""Exploratory fixed-rule candidates; all history previously exposed."""
from mb_discovery import *
from itertools import product
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z: raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 m,_=aggregate(raw,5);m=m.set_index('timestamp')
 c=m.close; rng=m.high-m.low; atr=rng.rolling(24).mean().shift()
 day=m.index.floor('D'); typical=(m.high+m.low+c)/3
 vwap=(typical*m.volume).groupby(day).cumsum()/m.volume.groupby(day).cumsum().replace(0,np.nan)
 dev=(c-vwap)/atr
 hi=m.high.shift().rolling(12).max();lo=m.low.shift().rolling(12).min()
 br=np.where(c>hi,1,np.where(c<lo,-1,0))
 er=(c-c.shift(12)).abs()/c.diff().abs().rolling(12).sum()
 mom=np.sign(c-c.shift(12))
 # Opening range ends 08:00 UTC; no future range used.
 pre=m[(m.index.hour==7)].groupby(lambda t:t.floor('D')).agg(hi=('high','max'),lo=('low','min'),n=('close','size'))
 lv=pre.reindex(day);lv.index=m.index
 opening=np.where((m.index.hour>=8)&(m.index.hour<10)&(lv.n==12),np.where((c>lv.hi)&(c.shift()<=lv.hi),1,np.where((c<lv.lo)&(c.shift()>=lv.lo),-1,0)),0)
 rev=np.where((m.low<lo)&(c>lo),1,np.where((m.high>hi)&(c<hi),-1,0))
 sigs={'MB15':np.where((dev.shift()<-2)&(dev>=-2),1,np.where((dev.shift()>2)&(dev<=2),-1,0)),
 'MB16':np.where(atr<atr.rolling(288).median().shift(),opening,0),
 'MB17':np.where((rev!=0)&(m.volume>m.volume.rolling(24).median().shift()),rev,0),
 'MB18':np.where((er>.65)&(er.shift()<=.65),mom,0),
 'MB19':np.where((rng.shift().rolling(6).mean()<.65*atr)&(rng>1.5*atr),br,0),
 'MB20':np.where((atr>.8)&(atr<=1.2)&(er>.5),br,0)}
 out=Path('mb15_20_out');out.mkdir(exist_ok=True);rows=[]
 for name,arr in sigs.items():
  sig=pd.Series(arr,index=m.index).fillna(0)
  for rr,cost in product([1.5,2],[.4,.8]):
   d,b,dd=simulate(raw,m,atr,sig,rr,cost)
   o,ob,odd=simulate(raw,m,atr,sig,rr,cost,start='2024')
   key=f'{name}_{rr}_{cost}';d.to_csv(out/f'{key}.csv',index=False);o.to_csv(out/f'{key}_oos.csv',index=False)
   rows.append(dict(key=key,strategy=name,rr=rr,cost=cost,**metrics(d.pnl),blocked=b,mtm_dd=dd,oos_n=len(o),oos_net=o.pnl.sum(),oos_pf=metrics(o.pnl)['pf'],oos_dd=odd))
 pd.DataFrame(rows).to_csv(out/'summary.csv',index=False);print(pd.DataFrame(rows).round(3).to_string(index=False))
if __name__=='__main__':main()
