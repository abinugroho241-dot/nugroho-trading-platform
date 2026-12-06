"""Audit public Stooq daily samples; endpoints do not certify sessions or licensing."""
import hashlib, json, io
from pathlib import Path
from urllib.request import urlopen, Request
import pandas as pd
from trading_lab.data import load_ohlcv
from trading_lab.cli import run_config

def main():
    root=Path("public_market_audit")
    root.mkdir(exist_ok=True)
    results=[]
    for symbol,market in [("spy.us","equity"),("eurusd","forex"),("^spx","index")]:
        entry={"symbol":symbol,"market":market}
        try:
            url="https://stooq.com/q/d/l/?s="+symbol+"&d1=20040101&d2=20241231&i=d"
            with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0"}),timeout=30) as response:
                raw=response.read(8_000_000)
            folder=root/symbol.replace("^","")
            folder.mkdir(exist_ok=True)
            (folder/"source.csv").write_bytes(raw)
            entry.update(source_url=url,raw_sha256=hashlib.sha256(raw).hexdigest(),raw_bytes=len(raw))
            frame=pd.read_csv(io.BytesIO(raw))
            frame.columns=frame.columns.str.strip().str.lower()
            required={"date","open","high","low","close"}
            if not required.issubset(frame.columns):
                raise ValueError("Provider response is not OHLC CSV; missing columns: "+", ".join(sorted(required-set(frame.columns))))
            # Date-only provider labels are not verified close timestamps.
            # Assign end-of-day UTC for daily research, explicitly approximate.
            frame["timestamp"]=pd.to_datetime(frame.pop("date")).dt.strftime("%Y-%m-%dT23:59:59Z")
            path=folder/"normalized.csv"
            frame.to_csv(path,index=False)
            meta=dict(as_of="2024-12-31T23:59:59Z",symbol=symbol,market=market,source=url,timeframe="1d")
            bars,quality=load_ohlcv(path,**meta)
            entry.update(raw_sha256=hashlib.sha256(raw).hexdigest(),quality=quality,rows=len(bars),timestamp_limitation="Date label mapped to UTC end of day; actual session close unverified")
            report=run_config({"data_path":str(path),"data":meta,"experiments":{"buy_and_hold":{},"momentum":{"lookback":[20,40]}},"research":{"train_size":500,"test_size":250,"simulations":100}},folder/"research")
            entry["research_complete"]=all(r["complete"] for r in report["reports"])
        except Exception as exc:
            entry["error"]=str(exc)
        results.append(entry)
    (root/"audit.json").write_text(json.dumps(results,indent=2,allow_nan=False))
    print(json.dumps(results,allow_nan=False))
    if any(not r.get("research_complete") for r in results):
        raise SystemExit("One or more public market sources unavailable or invalid")
if __name__=="__main__":
    main()
