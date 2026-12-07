"""Exploratory OOS, not untouched holdout. No live execution."""
import mb45_engine as engine
from mb45_signals import setups
from mb45_run import ARCHIVE_URL,MAX_ARCHIVE_BYTES,verify_archive,read_native_member
from urllib.request import urlopen
from io import BytesIO
from zipfile import ZipFile
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
from pathlib import Path

def variants(bars,n):
    s=setups(bars)
    yield "BASE",s,None
    yield "A",-s,None
    for h,name in [(1,"B"),(4,"C")]:
        q=bars.close.resample(f"{h}h").last().dropna()
        trend=np.sign(q.ewm(span=20,adjust=False).mean()-q.ewm(span=50,adjust=False).mean())
        trend.index+=pd.Timedelta(hours=h)
        aligned=trend.reindex(bars.index+pd.Timedelta(minutes=n),method="ffill").to_numpy()
        yield name,s.where(s==aligned,0),None
    tr=pd.concat([bars.high-bars.low,(bars.high-bars.close.shift()).abs(),(bars.low-bars.close.shift()).abs()],axis=1).max(axis=1)
    atr=tr.ewm(alpha=1/14,adjust=False,min_periods=14).mean()
    up=bars.high.diff();down=-bars.low.diff()
    p=100*up.where((up>down)&(up>0),0).ewm(alpha=1/14,adjust=False,min_periods=14).mean()/atr
    m=100*down.where((down>up)&(down>0),0).ewm(alpha=1/14,adjust=False,min_periods=14).mean()/atr
    adx=(100*(p-m).abs()/(p+m)).ewm(alpha=1/14,adjust=False,min_periods=14).mean()
    yield "D",s.where(adx>=25,0),None
    yield "E",s.where(atr>atr.shift().rolling(100).median(),0),None
    for h in (9,14,15):yield f"F{h}",s,h

def main():
    with urlopen(ARCHIVE_URL,timeout=120) as r:blob=r.read(MAX_ARCHIVE_BYTES+1)
    verify_archive(blob)
    with ZipFile(BytesIO(blob)) as z:raw=read_native_member(z,"m1")
    raw.time=pd.to_datetime(raw.time,utc=True)
    assert raw.time.is_monotonic_increasing and not raw.time.duplicated().any()
    out=Path("mb45_variants_out");out.mkdir(exist_ok=True)
    rows=[]
    for n in (1,5,15):
        bars=raw.set_index("time").resample(f"{n}min").agg({"open":"first","high":"max","low":"min","close":"last","tick_volume":"count"})
        bars=bars[bars.tick_volume==n]
        for name,s,h in variants(bars,n):
            for period,start,end in [("IS","2021","2024"),("OOS","2024","2026")]:
                b=bars[(bars.index>=start)&(bars.index<end)]
                r=raw[(raw.time>=start)&(raw.time<end)]
                engine.setups=lambda x:s.reindex(x.index).fillna(0)
                engine.entry_allowed=lambda t:pd.Timestamp(t).tz_convert("Asia/Jakarta").hour in ((h,) if h is not None else (9,14,15))
                j,e,pos=engine.replay(r,b,n)
                key=f"{name}_M{n}_{period}"
                j.to_csv(out/f"{key}_journal.csv",index=False)
                dd=100*(1-e.equity/e.equity.cummax().clip(lower=250))
                loss=-j.pnl[j.pnl<0].sum()
                rows.append(dict(key=key,trades=len(j),net=j.pnl.sum(),wr=(j.pnl>0).mean(),pf=j.pnl[j.pnl>0].sum()/loss if loss else None,dd=dd.max()))
                pd.DataFrame({"time":e.time,"equity":e.equity,"dd":dd}).set_index("time").resample("D").last().to_csv(out/f"{key}_daily.csv")
                if len(j):
                    for freq in ("D","ME","YE"):
                        j.set_index("exit_time").pnl.resample(freq).agg(["sum","count"]).to_csv(out/f"{key}_{freq}.csv")
                daily=pd.DataFrame({"time":e.time,"equity":e.equity,"dd":dd}).set_index("time").resample("D").last()
                for col in ("equity","dd"):
                    ax=daily[col].dropna().plot(title=f"{key} {col}")
                    ax.figure.savefig(out/f"{key}_{col}.png");plt.close(ax.figure)
                pd.DataFrame(rows).to_csv(out/"summary.csv",index=False)
if __name__=="__main__":main()
