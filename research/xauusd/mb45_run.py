"""Research only. Next available quote baseline; fixed indicative costs."""
import sys
from pathlib import Path
from zipfile import ZipFile
from urllib.request import urlopen
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"laboratory"))
from trading_lab.sepaul_archive import ARCHIVE_URL,MAX_ARCHIVE_BYTES,verify_archive,read_native_member
from mb45_engine import replay

def main():
    with urlopen(ARCHIVE_URL,timeout=120) as r: blob=r.read(MAX_ARCHIVE_BYTES+1)
    verify_archive(blob)
    from io import BytesIO
    with ZipFile(BytesIO(blob)) as z: raw=read_native_member(z,"m1")
    raw.time=pd.to_datetime(raw.time,utc=True)
    raw=raw[(raw.time>="2021")&(raw.time<"2026")].reset_index(drop=True)
    assert raw.time.is_monotonic_increasing and not raw.time.duplicated().any()
    out=Path("mb45_out");out.mkdir(exist_ok=True)
    summary=[]
    for n in (1,5,15):
        bars=raw.set_index("time").resample(f"{n}min").agg({"open":"first","high":"max","low":"min","close":"last","tick_volume":"count"})
        bars=bars[bars.tick_volume==n]
        for spread,slip in ((.32,.04),(.64,.08)):
            j,e,position=replay(raw,bars,n,spread,slip)
            key=f"M{n}_{spread}"
            j.to_csv(out/f"{key}_journal.csv",index=False)
            e["drawdown"]=100*(1-e.equity/e.equity.cummax().clip(lower=250))
            e.to_csv(out/f"{key}_equity.csv",index=False)
            for freq in ("D","ME","YE"):
                if len(j):
                    g=j.set_index("exit_time").pnl.resample(freq)
                    g.agg(["sum","count"]).to_csv(out/f"{key}_{freq}.csv")
            for col in ("equity","drawdown"):
                ax=e.plot(x="time",y=col,title=f"{key} {col}")
                ax.figure.savefig(out/f"{key}_{col}.png");plt.close(ax.figure)
            loss=-j.pnl[j.pnl<0].sum()
            summary.append(dict(key=key,trades=len(j),net=j.pnl.sum(),wr=(j.pnl>0).mean(),pf=j.pnl[j.pnl>0].sum()/loss if loss else None,dd=e.drawdown.max(),open_at_end=position is not None,diagnostic_only=True))
    pd.DataFrame(summary).to_csv(out/"summary.csv",index=False)
if __name__=="__main__":main()
