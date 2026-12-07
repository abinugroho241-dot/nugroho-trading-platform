"""Fixed-rule cross-session continuation/reversal; exploratory, exposed history."""
from mb_discovery import *
from itertools import product
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z: raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 m,_=aggregate(raw,30);m=m.set_index('timestamp')
 # completed last 30-minute candle at each session opening, one entry per session/day.
 atr=(m.high-m.low).rolling(24).mean().shift()
 # stop from previous completed 30-minute range, not narrow M5 range
 base=np.sign(m.close-m.open)
 out=Path('session_alt_capital');out.mkdir(exist_ok=True)
 rows=[]
 for zone,hour,label in [('Europe/London',8,'London'),('America/New_York',8,'NY')]:
  local=m.index.tz_convert(zone)
  for direction,rr,cost,capital in product([1,-1],[2],[.4],[100,500,1000]):
   sig=base.where((local.hour==hour)&(local.minute==0),0)*direction
   key=f'{label}_{direction}_{rr}_{cost}_{capital}'
   d,b,dd=simulate(raw,m,atr,sig,rr,cost,initial=capital)
   d.to_csv(out/f'{key}.csv',index=False)
   o,ob,odd=simulate(raw,m,atr,sig,rr,cost,initial=capital,start='2024')
   o.to_csv(out/f'{key}_oos.csv',index=False)
   row=dict(capital=capital,key=key,session=label,direction=direction,rr=rr,cost=cost,**metrics(d.pnl,capital),blocked=b,mtm_dd=dd,oos_n=len(o),oos_net=o.pnl.sum(),oos_pf=metrics(o.pnl,capital)['pf'],oos_dd=odd,oos_blocked=ob)
   rows.append(row)
 pd.DataFrame(rows).to_csv(out/'summary.csv',index=False)
 print(pd.DataFrame(rows).to_string(index=False))
if __name__=='__main__':main()
