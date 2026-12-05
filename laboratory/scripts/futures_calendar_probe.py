"""Diagnostic only: third-party calendars and public endpoints are not certified."""
import json
from pathlib import Path
from urllib.request import Request,urlopen
import hashlib
import pandas as pd
import pandas_market_calendars as mcal

def main():
    audit=json.loads(Path("yahoo_probe.json").read_text())
    results=[]
    for row in audit:
        if row["symbol"] not in ("ES=F","CL=F"): continue
        name="CME_Equity" if row["symbol"]=="ES=F" else "CMEGlobex_Energy"
        out={"symbol":row["symbol"],"calendar":name,"certified":False}
        try:
            schedule=mcal.get_calendar(name).schedule("2004-01-01","2024-12-31")
            sessions=set(schedule.index.strftime("%Y-%m-%d"))
            missing=[x[:10] for x in row["missing_ohlc_dates"]]
            observed=set(row.get("observed_dates",[]))
            if observed:
                bounded={d for d in sessions if min(observed)<=d<=max(observed)}
                out.update(absent_session_labels=sorted(bounded-observed),unexpected_session_labels=sorted(observed-sessions),duplicate_labels=len(row["observed_dates"])-len(observed))
            out.update(expected_sessions=len(sessions),missing_on_session=[x for x in missing if x in sessions],missing_off_session=[x for x in missing if x not in sessions],calendar_limitation="Third-party calendar rules; not independently certified historical exchange notices")
        except Exception as exc: out["calendar_error"]=str(exc)
        code="ES1" if row["symbol"]=="ES=F" else "CL1"
        url=f"https://data.nasdaq.com/api/v3/datasets/CHRIS/CME_{code}.csv?start_date=2004-01-01&end_date=2024-12-31"
        try:
            with urlopen(Request(url,headers={"User-Agent":"TradingResearchLab/1.0"}),timeout=20) as response:
                raw=response.read(8_000_001)
            if len(raw)>8_000_000: raise ValueError("Oversize response")
            import io
            frame=pd.read_csv(io.BytesIO(raw))
            if not {"Date","Open","High","Low","Settle"}.issubset(frame.columns): raise ValueError("Unexpected schema")
            dates=pd.to_datetime(frame.Date,errors="raise")
            out["alternative"]={"url":url,"sha256":hashlib.sha256(raw).hexdigest(),"rows":len(frame),"first":str(dates.min()),"last":str(dates.max()),"missing_ohlc":int(frame[["Open","High","Low","Settle"]].isna().any(axis=1).sum()),"rights_verified":False,"roll_verified":False}
        except Exception as exc: out["alternative_error"]=str(exc)
        # Independent public CSV probe; no credentials, no access-control bypass.
        url2="https://stooq.com/q/d/l/?s="+("es.f" if code=="ES1" else "cl.f")+"&d1=20040101&d2=20241231&i=d"
        try:
            with urlopen(Request(url2,headers={"User-Agent":"TradingResearchLab/1.0"}),timeout=20) as response:
                raw2=response.read(8_000_001)
            if len(raw2)>8_000_000: raise ValueError("Oversize response")
            import io
            f=pd.read_csv(io.BytesIO(raw2))
            cols=["Open","High","Low","Close"]
            if not {"Date",*cols}.issubset(f.columns): raise ValueError("OHLC schema unavailable")
            dates=pd.to_datetime(f.Date,errors="raise")
            out["stooq"]={"url":url2,"sha256":hashlib.sha256(raw2).hexdigest(),"rows":len(f),"first":str(dates.min()),"last":str(dates.max()),"duplicates":int(dates.duplicated().sum()),"missing":int(f[cols].isna().any(axis=1).sum()),"nonpositive":int((f[cols]<=0).any(axis=1).sum()),"rights_verified":False,"roll_verified":False}
        except Exception as exc: out["stooq_error"]=str(exc)
        results.append(out)
    Path("futures_calendar_probe.json").write_text(json.dumps(results,indent=2))
    print(json.dumps(results))
    raise SystemExit(1) # certification remains blocked until independent evidence
if __name__=="__main__": main()
