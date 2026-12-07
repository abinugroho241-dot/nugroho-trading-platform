"""Fixed exploratory hypotheses; prior dataset exposure; execution proxy."""
from mb_discovery import *
from itertools import product
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z: raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 m,_=aggregate(raw,5);m=m.set_index('timestamp');c=m.close
 atr=(m.high-m.low).rolling(24).mean().shift()
 d=c.diff();g=d.clip(lower=0).ewm(alpha=1/14,adjust=False,min_periods=14).mean();l=(-d.clip(upper=0)).ewm(alpha=1/14,adjust=False,min_periods=14).mean();r=100*g/(g+l)
 mid=c.rolling(20).mean().shift();sd=c.rolling(20).std().shift();upper=mid+2*sd;lower=mid-2*sd
 hi=m.high.shift(2).rolling(20).max();lo=m.low.shift(2).rolling(20).min()
 ph=m.high.shift(2).where((m.high.shift(2)>m.high.shift(4))&(m.high.shift(2)>m.high.shift(3))&(m.high.shift(2)>m.high.shift(1))&(m.high.shift(2)>m.high)).ffill().shift()
 pl=m.low.shift(2).where((m.low.shift(2)<m.low.shift(4))&(m.low.shift(2)<m.low.shift(3))&(m.low.shift(2)<m.low.shift(1))&(m.low.shift(2)<m.low)).ffill().shift()
 z=(c-c.shift(3))/atr
 # RSI recovery and local oscillator breakout, not exact Wilder failure swing.
 a={'MB33':np.where((r.shift(2)<30)&(r.shift()>30)&(r>r.shift()),1,np.where((r.shift(2)>70)&(r.shift()<70)&(r<r.shift()),-1,0)),
 'MB34':np.where((c.shift()<lower.shift())&(c>=lower),1,np.where((c.shift()>upper.shift())&(c<=upper),-1,0)),
 'MB35':np.where((c.shift()>hi)&(m.low<=hi)&(c>hi),1,np.where((c.shift()<lo)&(m.high>=lo)&(c<lo),-1,0)),
 'MB36':np.where((c>hi)&(c-m.open>1.5*atr),1,np.where((c<lo)&(m.open-c>1.5*atr),-1,0)),
 'MB37':np.where((c>ph)&(c.shift()<=ph),1,np.where((c<pl)&(c.shift()>=pl),-1,0)),
 'MB38':np.where((z.shift()<-3)&(c>m.open),1,np.where((z.shift()>3)&(c<m.open),-1,0))}
 out=Path('mb33_38_out');out.mkdir(exist_ok=True);rows=[]
 for name,v in a.items():
  sig=pd.Series(v,index=m.index)
  for rr,cost in product([1.5,2],[.4,.8]):
   for label,start,end in [('full','2021','2026'),('IS','2021','2024'),('OOS','2024','2026')]:
    j,b,dd=simulate(raw,m,atr,sig,rr,cost,start=start,end=end);j.to_csv(out/f'{name}_{rr}_{cost}_{label}.csv',index=False)
    rows.append(dict(strategy=name,rr=rr,cost=cost,period=label,**metrics(j.pnl),blocked=b,mtm_dd=dd))
 pd.DataFrame(rows).to_csv(out/'summary.csv',index=False)
 print(pd.DataFrame(rows).query("period=='OOS'").to_string(index=False))
if __name__=='__main__':main()
