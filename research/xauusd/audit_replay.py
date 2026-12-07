from mb_discovery import *
from audit_engine_v1 import simulate_corrected
def main():
 verify_archive(Path('sepaul.zip').read_bytes())
 with ZipFile('sepaul.zip') as z:raw=read_native_member(z,'m1')
 raw.time=pd.to_datetime(raw.time,utc=True);raw=raw[(raw.time>='2021')&(raw.time<'2026')].reset_index(drop=True)
 m,atr,sigs=signals(raw);rows=[]
 for name,sig in sigs.items():
  for rr in [1.5,2]:
   for cost in [.4,.8]:
    for engine in ['old','corrected']:
     if engine=='old': j,b,dd=simulate(raw,m,atr,sig,rr,cost)
     else:j,b,dd=simulate_corrected(raw,atr,sig,rr,spread=cost*.8,slip=cost*.1)
     rows.append(dict(strategy=name,rr=rr,cost=cost,engine=engine,**metrics(j.pnl),blocked=b,mtm_dd=dd))
 pd.DataFrame(rows).to_csv('audit_replay.csv',index=False)
 print(pd.DataFrame(rows).groupby('engine').agg(n=('n','sum'),net=('net','sum'),blocked=('blocked','sum'),positive=('net',lambda x:(x>0).sum())))
if __name__=='__main__':main()
