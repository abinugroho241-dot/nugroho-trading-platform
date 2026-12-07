import hashlib, io, json
from pathlib import Path
from urllib.request import urlopen
import pandas as pd

def main():
    results=[]
    for series,market in [("DEXUSEU","forex"),("NASDAQCOM","index"),("DCOILWTICO","commodity_spot")]:
        row={"series":series,"market":market,"ohlc_ready":False,"session_certified":False}
        try:
            url=f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}&cosd=2004-01-01&coed=2024-12-31"
            with urlopen(url,timeout=40) as response:
                raw=response.read(4_000_001)
            if len(raw)>4_000_000: raise ValueError("Response too large")
            row.update(url=url,sha256=hashlib.sha256(raw).hexdigest())
            df=pd.read_csv(io.BytesIO(raw))
            if series not in df or len(df.columns)!=2: raise ValueError("Unexpected provider schema")
            dates=pd.to_datetime(df.iloc[:,0],errors="raise")
            values=pd.to_numeric(df[series],errors="coerce")
            valid=dates[values.notna()]
            if valid.empty or valid.duplicated().any() or not valid.is_monotonic_increasing: raise ValueError("Invalid observation dates")
            if not values.dropna().map(__import__("math").isfinite).all(): raise ValueError("Nonfinite observations")
            row.update(first=str(valid.min().date()),last=str(valid.max().date()),observations=len(valid),missing=int(values.isna().sum()),span_days=int((valid.max()-valid.min()).days),endpoint_span_20y=bool(valid.max()>=valid.min()+pd.DateOffset(years=20)))
        except Exception as exc:
            row["error"]=str(exc)
        results.append(row)
    Path("fred_coverage.json").write_text(json.dumps(results,indent=2))
    print(json.dumps(results))
    if any("error" in r or not r.get("endpoint_span_20y") for r in results): raise SystemExit(1)
if __name__=="__main__": main()
