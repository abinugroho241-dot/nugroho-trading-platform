"""Exploratory M5 signals, M1 next-open execution; archive clock unverified."""
import argparse, pathlib, sys, json
import numpy as np
import pandas as pd
from numba import njit
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"sede"))
from discover import load

@njit
def simulate(t,o,h,l,signal,stop,fee):
    rows=[]
    i=0
    while i<len(t)-1:
        s=signal[i]
        if s==0 or t[i+1]-t[i]!=1:
            i+=1
            continue
        j=i+1
        entry=o[j]
        risk=s*(entry-stop[i])
        if risk<0.8 or risk>4:
            i+=1
            continue
        target=entry+s*(2*(risk+fee)+fee)
        k=j
        exitp=entry
        reason=0
        while k<len(t):
            if k>j and t[k]-t[k-1]!=1:
                exitp=o[k]
                reason=3
                break
            if (s==1 and l[k]<=stop[i]) or (s==-1 and h[k]>=stop[i]):
                exitp=min(o[k],stop[i]) if s==1 else max(o[k],stop[i])
                reason=1
                break
            if (s==1 and h[k]>=target) or (s==-1 and l[k]<=target):
                exitp=target
                reason=2
                break
            if k-j>=30:
                exitp=o[k]
                reason=4
                break
            k+=1
        if k==len(t):
            break
        rows.append((j,k,s,entry,stop[i],target,exitp,(s*(exitp-entry)-fee)/(risk+fee),reason))
        i=k
    return rows

def signals(b):
    o,h,l,c=[b[x] for x in ('open','high','low','close')]
    atr=pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1).rolling(14).mean()
    support=l.shift().rolling(20).min()
    resistance=h.shift().rolling(20).max()
    bull=(c>o)&((o-l)>=.8*(c-o).abs())
    bear=(c<o)&((h-o)>=.8*(c-o).abs())
    base=(c.shift()-o.shift()).abs()<=.6*atr.shift()
    up=base&(c-o>=1.2*atr)&(c>h.shift())
    down=base&(o-c>=1.2*atr)&(c<l.shift())
    demand=l.shift().where(up).ffill(limit=12).shift()
    supply=h.shift().where(down).ffill(limit=12).shift()
    rbs=resistance.where(c>resistance).ffill(limit=12).shift()
    sbr=support.where(c<support).ffill(limit=12).shift()
    contiguous=b.index.to_series().diff().eq(pd.Timedelta(minutes=5)).rolling(22).sum().eq(22)
    for name,buy,sell in [
        ('SNR',bull&(l<=support+.2*atr)&(c>support),bear&(h>=resistance-.2*atr)&(c<resistance)),
        ('SND',bull&(l<=demand+.2*atr)&(c>demand),bear&(h>=supply-.2*atr)&(c<supply)),
        ('SBR',pd.Series(False,index=b.index),bear&(h>=sbr-.2*atr)&(c<sbr)),
        ('RBS',bull&(l<=rbs+.2*atr)&(c>rbs),pd.Series(False,index=b.index))]:
        s=np.where(contiguous&buy&~sell,1,np.where(contiguous&sell&~buy,-1,0))
        yield name,s,np.where(s==1,l-.25*atr,h+.25*atr)

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--data',nargs='+',required=True)
    p.add_argument('--out',required=True)
    a=p.parse_args()
    out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
    d=load(a.data,out)
    t=d.index.asi8//60_000_000_000
    o,h,l=[d[x].to_numpy(dtype=float) for x in ('open','high','low')]
    b=d.resample('5min').agg({'open':'first','high':'max','low':'min','close':'last','timestamp':'count'}).query('timestamp==5')
    end=b.index.asi8//60_000_000_000+4
    idx=np.searchsorted(t,end)
    ok=(idx<len(t))&(t[np.minimum(idx,len(t)-1)]==end)
    metrics=[]
    for name,s,st in signals(b):
        sig=np.zeros(len(t),dtype=np.int8);stop=np.zeros(len(t))
        sig[idx[ok]]=s[ok];stop[idx[ok]]=st[ok]
        for fee in (.36,.42,.63,.84):
            rows=simulate(t,o,h,l,sig,stop,fee)
            ledger=pd.DataFrame(rows,columns=['entry_i','exit_i','side','entry','stop','target','exit','R','reason'])
            ledger['entry_time']=d.index[ledger.entry_i.astype(int)]
            ledger['exit_time']=d.index[ledger.exit_i.astype(int)]
            ledger.to_csv(out/f'{name}_{fee}.csv',index=False)
            for period,mask in [('development',ledger.entry_time.dt.year<=2014),('validation',ledger.entry_time.dt.year.between(2015,2020)),('recent',ledger.entry_time.dt.year>=2021)]:
                r=ledger.loc[mask,'R'];eq=np.r_[0,r.cumsum()]
                gp=r[r>0].sum();gl=-r[r<0].sum()
                metrics.append(dict(method=name,cost=fee,period=period,trades=len(r),win_rate=(r>0).mean(),pf=gp/gl if gl else None,expectancy=r.mean(),net_R=r.sum(),max_DD_R=(np.maximum.accumulate(eq)-eq).max()))
    pd.DataFrame(metrics).to_csv(out/'metrics.csv',index=False)
    print(pd.DataFrame(metrics).to_string(index=False))
if __name__=='__main__':
    main()
