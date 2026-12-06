"""Experimental Yahoo chart endpoint; access and data rights not certified."""
import json, hashlib
from urllib.request import Request, urlopen
from urllib.parse import quote
from pathlib import Path
import pandas as pd
from trading_lab.data import load_ohlcv
from trading_lab.pipeline import research

def main():
    results=[]
    for symbol,market in [("SPY","equity"),("ES=F","futures"),("CL=F","futures")]:
        row={"symbol":symbol,"market":market,"certified":False}
        try:
            url="https://query1.finance.yahoo.com/v8/finance/chart/"+quote(symbol,safe="")+"?period1=1072915200&period2=1735689600&interval=1d&events=div%2Csplits"
            with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0"}),timeout=30) as response:
                raw=response.read(8_000_001)
            if len(raw)>8_000_000: raise ValueError("Oversize response")
            row.update(source=url,sha256=hashlib.sha256(raw).hexdigest())
            chart=json.loads(raw)["chart"]["result"][0]
            frame=pd.DataFrame(chart["indicators"]["quote"][0])
            frame["timestamp"]=pd.to_datetime(chart["timestamp"],unit="s",utc=True).normalize()+pd.Timedelta(hours=23,minutes=59,seconds=59)
            row["observed_dates"]=[str(t.date()) for t in frame["timestamp"]]
            events=chart.get("events",{})
            row["corporate_action_metadata_present"]="events" in chart
            row["reported_dividend_events"]=len(events.get("dividends",{}))
            row["reported_split_events"]=len(events.get("splits",{}))
            adjusted=chart["indicators"].get("adjclose",[])
            if adjusted:
                a=pd.Series(adjusted[0]["adjclose"],dtype=float)
                ratio=a/frame["close"]
                row["adjusted_close_missing"]=int(a.isna().sum())
                row["adjustment_ratio_changes"]=int((ratio.diff().abs()>1e-6).sum())
            row["corporate_actions_certified"]=False
            missing=frame[["open","high","low","close"]].isna().any(axis=1)
            row.update(raw_rows=len(frame),missing_ohlc_rows=int(missing.sum()),missing_ohlc_dates=[str(t) for t in frame.loc[missing,"timestamp"]],nonpositive_ohlc_rows=int((frame[["open","high","low","close"]]<=0).any(axis=1).sum()))
            # Do not silently drop missing sessions or invent prices.
            path=Path("probe_"+symbol.replace("=","_")+".csv")
            frame.to_csv(path,index=False)
            bars,quality=load_ohlcv(path,as_of="2024-12-31T23:59:59Z",symbol=symbol,market=market,source=url,timeframe="1d")
            row.update(rows=len(bars),quality=quality,limitations=["Daily labels mapped to UTC end of day; session close unverified","Corporate actions and futures roll methodology unverified","Provider terms and redistribution rights unverified"])
            if symbol=="SPY":
                report=research(bars,{"buy_and_hold":{},"momentum":{"lookback":[10,20,40]},"sma_cross":{"fast":[10,20],"slow":[50,100]}},train_size=500,test_size=250,simulations=100,periods_per_year=252)
                row["research_complete"]=all(r["complete"] for r in report["reports"])
                row["oos_folds"]=sum(len(r["folds"]) for r in report["reports"])
                row["research_scope"]="exploratory price-only; corporate actions and session timestamps unverified"
                Path("spy_research_summary.json").write_text(json.dumps({"complete":row["research_complete"],"folds":row["oos_folds"],"strategies":[{"strategy":r["strategy"],"metrics":[f["metrics"] for f in r["folds"]]} for r in report["reports"]]},allow_nan=False,indent=2))
                if not row["research_complete"]: raise ValueError("Incomplete SPY research")
            path.unlink()
        except Exception as exc:
            row["error"]=str(exc)
        results.append(row)
    Path("yahoo_probe.json").write_text(json.dumps(results,indent=2,default=str))
    print(json.dumps(results,default=str))
    if any("error" in r for r in results): raise SystemExit(1)
if __name__=="__main__": main()
