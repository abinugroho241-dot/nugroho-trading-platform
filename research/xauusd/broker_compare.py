from mb_discovery import *
from broker_compare_engine import simulate_corrected
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z:raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 m,atr,sigs=signals(raw);rows=[];out=Path('broker_compare_out');out.mkdir(exist_ok=True)
 for name,sig in sigs.items():
  for rr in [1.5,2]:
   for cost in [.4,.8]:
    for account,contract,maxlot in [('Premium',100,60),('Cent',1,200)]:
     for phase,start,end in [('full','2021','2026'),('OOS','2024','2026')]:
      j,b,dd=simulate_corrected(raw,atr,sig,rr,spread=cost*.8,slip=cost*.1,contract=contract,max_lot=maxlot,start=start,end=end)
      rows.append(dict(strategy=name,rr=rr,cost=cost,account=account,phase=phase,**metrics(j.pnl),blocked=b,mtm_dd=dd))
      if name=='MB02' and rr==2 and cost==.4 and phase=='full':j.to_csv(out/f'{account}_journal.csv',index=False)
 pd.DataFrame(rows).to_csv(out/'summary.csv',index=False)
 print(pd.DataFrame(rows).groupby(['phase','account']).agg(n=('n','sum'),net=('net','sum'),blocked=('blocked','sum'),positive=('net',lambda x:(x>0).sum())))
if __name__=='__main__':main()
