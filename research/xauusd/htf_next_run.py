from mb45_variants import *
from htf_next_signals import candidates
from htf_sweep_signals import candidates as old_candidates
from as01_timing_signals import candidates as controls
import as01_timing_engine as engine
import matplotlib.pyplot as plt

def main():
    with urlopen(ARCHIVE_URL,timeout=120) as r: blob=r.read(MAX_ARCHIVE_BYTES+1)
    verify_archive(blob)
    with ZipFile(BytesIO(blob)) as z: raw=read_native_member(z,"m1")
    raw.time=pd.to_datetime(raw.time,utc=True)
    assert raw.time.is_monotonic_increasing and not raw.time.duplicated().any()
    def aggregate(n,offset='0h'):
        b=raw.set_index("time").resample(f"{n}min",offset=offset).agg({"open":"first","high":"max","low":"min","close":"last","tick_volume":"count"})
        return b[b.tick_volume==n]
    out=Path("htf_next_out");out.mkdir(exist_ok=True)
    rows=[];rng=np.random.default_rng(46)
    bars15=aggregate(15)
    audit=[]
    for k in (60,240):
        h=aggregate(k); b=aggregate(5); t=b.index.floor(f'{k}min')-pd.Timedelta(minutes=k)
        local=b.index.tz_convert('Asia/Jakarta'); mask=local.hour==9
        hi=h.high.reindex(t).to_numpy(); lo=h.low.reindex(t).to_numpy()
        audit.append(dict(minutes=k,complete=len(h),entry_bars=int(mask.sum()),available=int((mask & np.isfinite(hi)).sum()),sweeps=int((mask & (((b.low<lo)&(b.close>lo))|((b.high>hi)&(b.close<hi)))).sum())))
    pd.DataFrame(audit).to_csv(out/'range_audit.csv',index=False)
    configs=list(candidates(aggregate))+[x for x in old_candidates(aggregate) if x[0] in ('MTF02','MTF05','MTF06')]+[(name,s,h,m,bars15,15) for name,s,h,m in controls(bars15) if name in ('T00','T05')]
    for name,s,hours,mode,bars,n in configs:
        for period,start,end in [("IS","2021","2024"),("OOS","2024","2026")]+[(f"WF{y}",str(y),str(y+1)) for y in (2022,2023,2024,2025)]:
            for spread,slip in ([(.32,.04),(.64,.08)] if period in ("IS","OOS") else [(.32,.04)]):
                b=bars[(bars.index>=start)&(bars.index<end)]
                r=raw[(raw.time>=start)&(raw.time<end)]
                engine.setups=lambda x:s.reindex(x.index).fillna(0)
                engine.entry_allowed=lambda t:pd.Timestamp(t).tz_convert("Asia/Jakarta").hour in hours
                j,e,pos=engine.replay(r,b,n,spread,slip,max_age=n,reentry=mode,fill_only=name!='T00')
                key=f"{name}_{period}_{spread}"
                j.to_csv(out/f"{key}_journal.csv",index=False)
                if len(j):
                    local=pd.to_datetime(j.entry_time,utc=True).dt.tz_convert("Asia/Jakarta")
                    assert (local.dt.hour==9).all()
                    j.assign(fill_slot=local.dt.strftime("%H:%M")).groupby("fill_slot").pnl.agg(["count","sum","mean"]).to_csv(out/f"{key}_slot.csv")
                j.assign(win=j.pnl>0,age_bucket=pd.cut(j.signal_age_min,[-1,0,15,60,1440,float("inf")])).groupby(["win","age_bucket"],observed=True).pnl.agg(["count","sum","mean"]).to_csv(out/f"{key}_age_audit.csv")
                j.assign(year=pd.to_datetime(j.entry_time,utc=True).dt.year,win=j.pnl>0).groupby(["year","side","win"]).pnl.agg(["count","sum","mean"]).to_csv(out/f"{key}_year_side_audit.csv")
                dd=100*(1-e.equity/e.equity.cummax().clip(lower=250))
                loss=-j.pnl[j.pnl<0].sum()
                daily=e.assign(dd=dd).set_index("time").resample("D").last()
                daily.to_csv(out/f"{key}_daily.csv")
                for col in ("equity","dd"):
                    ax=daily[col].dropna().plot(title=f"{key} {col}")
                    ax.figure.savefig(out/f"{key}_{col}.png");plt.close(ax.figure)
                mc=[]
                if len(j):
                    for freq in ("D","W","ME","YE"):
                        tab=j.set_index("exit_time").pnl.resample(freq).agg(["sum","count"])
                        tab.to_csv(out/f"{key}_{freq}.csv")
                        ax=tab["sum"].plot(title=f"{key} {freq} realized P/L")
                        ax.figure.savefig(out/f"{key}_{freq}.png");plt.close(ax.figure)
                    prev=j.balance-j.pnl
                    returns=(j.pnl/prev).to_numpy()
                    for _ in range(1000):
                        idx=(rng.integers(0,len(j),size=(len(j)+min(10,max(1,len(j)//3))-1)//min(10,max(1,len(j)//3)))[:,None]+np.arange(min(10,max(1,len(j)//3))))%len(j)
                        path=250*np.cumprod(1+returns[idx.ravel()[:len(j)]])
                        mc.append((path[-1],100*np.max(1-path/np.maximum.accumulate(np.r_[250,path])[1:])))
                    pd.DataFrame(mc,columns=["terminal","maxdd"]).to_csv(out/f"{key}_mc.csv",index=False)
                rows.append(dict(key=key,trades=len(j),net=j.pnl.sum(),wr=(j.pnl>0).mean(),pf=j.pnl[j.pnl>0].sum()/loss if loss else None,dd=dd.max(),mc_loss=np.mean(np.array(mc)[:,0]<250) if mc else None))
                pd.DataFrame(rows).to_csv(out/"summary.csv",index=False)
if __name__=="__main__":main()
