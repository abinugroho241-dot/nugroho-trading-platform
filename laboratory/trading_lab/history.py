"""Strict Binance monthly archive stitching. Research only; no synthetic bars."""
import json
import hashlib
import numpy as np
from pathlib import Path
import pandas as pd
from .binance_archive import INTERVAL_MS, download_monthly, parse_monthly_zip
from .quality import analyze_quality, dataset_sha256, normalize_symbol, normalize_timeframe

class HistoryError(ValueError): pass

def months_in_window(start, end):
    a,b=pd.Timestamp(start),pd.Timestamp(end)
    if a.tzinfo is None or b.tzinfo is None: raise HistoryError("Timezone-aware dates required")
    a,b=a.tz_convert("UTC"),b.tz_convert("UTC")
    if a>b: raise HistoryError("Start after end")
    aa=a.tz_localize(None).to_period("M")
    bb=b.tz_localize(None).to_period("M")
    return [(p.year,p.month) for p in pd.period_range(aa,bb,freq="M")]

def assemble_history(*, symbol, timeframe, start, as_of, fetcher=download_monthly, allow_incomplete=False):
    symbol=normalize_symbol(symbol); timeframe=normalize_timeframe(timeframe)
    a,b=pd.Timestamp(start),pd.Timestamp(as_of)
    if a.tzinfo is None or b.tzinfo is None: raise HistoryError("Timezone-aware range required")
    a,b=a.tz_convert("UTC"),b.tz_convert("UTC")
    if b>pd.Timestamp.now(tz="UTC"): raise HistoryError("Cannot fetch future history")
    if timeframe not in INTERVAL_MS or a > b:
        raise HistoryError("Invalid Binance timeframe or reversed window")
    interval = pd.Timedelta(milliseconds=INTERVAL_MS[timeframe])
    first_close, last_close = a.ceil(interval), b.floor(interval)
    if first_close > last_close:
        raise HistoryError("No completed bars in requested date window")
    # Monthly archive membership follows the OPEN time, including at month boundaries.
    jobs = months_in_window(first_close - interval, last_close - interval)
    frames=[]; provenance=[]; failures=[]
    for year,month in jobs:
        try:
            blob,source=fetcher(symbol,timeframe,year,month)
            if source.get("checksum_verified") is not True or not source.get("sha256"):
                raise HistoryError("Unverified archive checksum")
            if hashlib.sha256(blob).hexdigest() != source["sha256"]:
                raise HistoryError("Returned archive bytes differ from recorded checksum")
            frame=parse_monthly_zip(blob,symbol=symbol,timeframe=timeframe,year=year,month=month)
            frames.append(frame)
            provenance.append({"year":year,"month":month,"bars":len(frame),
                               "url":source.get("url"),"sha256":source["sha256"],"checksum_verified":True})
        except Exception as exc:
            failures.append({"year":year,"month":month,"reason":f"{type(exc).__name__}: {str(exc)[:240]}"})
            if not allow_incomplete:
                raise HistoryError(f"Archive {year}-{month:02d} invalid or missing: {exc}") from exc
    if not frames: raise HistoryError("No verified monthly archives")
    df=pd.concat(frames,ignore_index=True)
    df["timestamp"]=pd.to_datetime(df.timestamp,utc=True)
    df=df.loc[(df.timestamp>=a)&(df.timestamp<=b)].copy()
    if df.empty: raise HistoryError("No completed bars in requested date window")
    if df.timestamp.duplicated().any() or not df.timestamp.is_monotonic_increasing:
        raise HistoryError("Duplicate or unsorted bars across monthly archives")
    for col in ("open","high","low","close","volume"):
        df[col]=pd.to_numeric(df[col],errors="raise")
    if not np.isfinite(df[["open","high","low","close","volume"]].to_numpy(dtype=float)).all():
        raise HistoryError("Nonfinite OHLCV")
    if (df[["open","high","low","close"]] <= 0).any().any() or (df.volume < 0).any():
        raise HistoryError("Nonpositive OHLC or negative volume")
    if ((df.high < df[["open","close","low"]].max(axis=1)) |
        (df.low > df[["open","close","high"]].min(axis=1))).any():
        raise HistoryError("Malformed OHLC")
    df=df.reset_index(drop=True)
    quality=analyze_quality(df,timeframe=timeframe,market="crypto",continuous=True)
    boundary_complete = df.timestamp.iloc[0] == first_close and df.timestamp.iloc[-1] == last_close
    incomplete=not boundary_complete or bool(failures) or quality["estimated_missing_candles"]>0 or quality["irregular_intervals"]>0
    report={"schema_version":"0.5.0","symbol":symbol,"market":"crypto","timeframe":timeframe,
       "target_start_utc":a.isoformat(),"target_end_utc":b.isoformat(),
       "actual_start_utc":df.timestamp.iloc[0].isoformat(),
       "actual_end_utc":df.timestamp.iloc[-1].isoformat(),
       "expected_first_close_utc":first_close.isoformat(),"expected_last_close_utc":last_close.isoformat(),
       "boundary_complete":bool(boundary_complete),"archive_months_requested":len(jobs),"archive_months_verified":len(provenance),
       "archive_failures":failures,"archive_provenance":provenance,"bars":len(df),
       "dataset_sha256":dataset_sha256(df),"quality":quality,
       "data_integrity":"INCOMPLETE" if incomplete else "PRELIMINARY_PASS",
       "backtest_ready":False,
       "backtest_blockers":(["Missing/unverified archive or timeline gaps"] if incomplete else [])+
          ["Price source/execution costs not yet independently certified"],
       "limitations":["Endpoint coverage is not proof of 20-year history",
                      "Data collection is not a backtest or validation of returns"]}
    if incomplete and not allow_incomplete: raise HistoryError("Timeline contains gaps")
    return df,report

def write_research_outputs(df, report, directory):
    directory=Path(directory); directory.mkdir(parents=True,exist_ok=True)
    csv=directory/"historical_ohlcv.csv"; audit=directory/"audit_report.json"
    df.to_csv(csv,index=False,date_format="%Y-%m-%dT%H:%M:%S.%f%z")
    audit.write_text(json.dumps(report,indent=2,default=str),encoding="utf-8")
    return {"csv":str(csv),"report":str(audit)}
