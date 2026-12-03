"""Bid/ask OHLC ingestion, validation, and M1-to-M5 aggregation."""
from __future__ import annotations
from pathlib import Path
import hashlib
import json
import pandas as pd

REQUIRED = ["timestamp", "open", "high", "low", "close"]

def _read_side(path: str | Path, side: str) -> pd.DataFrame:
    frame = pd.read_csv(path)
    missing = [c for c in REQUIRED if c not in frame.columns]
    if missing:
        raise ValueError(f"{side} file missing columns: {missing}")
    raw_ts = pd.to_numeric(frame["timestamp"], errors="coerce")
    if raw_ts.isna().any():
        raise ValueError(f"{side} contains non-numeric timestamps")
    # Explicitly require epoch milliseconds; never guess seconds vs milliseconds.
    if raw_ts.abs().median() < 100_000_000_000:
        raise ValueError(f"{side} timestamp appears not to be Unix milliseconds")
    frame["timestamp"] = pd.to_datetime(raw_ts, unit="ms", utc=True, errors="raise")
    for col in REQUIRED[1:]:
        frame[col] = pd.to_numeric(frame[col], errors="coerce")
    if frame[REQUIRED[1:]].isna().any().any():
        raise ValueError(f"{side} contains missing/non-numeric OHLC values")
    if frame["timestamp"].duplicated().any():
        raise ValueError(f"{side} contains duplicate timestamps")
    if not frame["timestamp"].is_monotonic_increasing:
        raise ValueError(f"{side} timestamps are not sorted ascending")
    bad = (frame.high < frame[["open", "close", "low"]].max(axis=1)) | (frame.low > frame[["open", "close", "high"]].min(axis=1)) | (frame.high < frame.low)
    if bad.any():
        raise ValueError(f"{side} contains {int(bad.sum())} invalid OHLC rows")
    return frame[["timestamp", "open", "high", "low", "close"]].rename(
        columns={c: f"{c}_{side}" for c in REQUIRED[1:]}
    )

def load_bid_ask(bid_path: str | Path, ask_path: str | Path) -> tuple[pd.DataFrame, dict]:
    bid, ask = _read_side(bid_path, "bid"), _read_side(ask_path, "ask")
    merged = bid.merge(ask, on="timestamp", how="inner", validate="one_to_one")
    if merged.empty:
        raise ValueError("No matching bid/ask timestamps")
    merged["spread_close"] = merged.close_ask - merged.close_bid
    if (merged[["spread_close"]] < 0).any().any():
        raise ValueError("Negative close spread detected; inspect source side labels")
    report = {
        "instrument": "XAUUSD", "timezone": "UTC", "timestamp_unit": "unix_epoch_milliseconds",
        "bid_rows": int(len(bid)), "ask_rows": int(len(ask)), "matched_rows": int(len(merged)),
        "bid_only_rows": int(len(bid) - len(merged)), "ask_only_rows": int(len(ask) - len(merged)),
        "first_utc": merged.timestamp.min().isoformat(), "last_utc": merged.timestamp.max().isoformat(),
        "median_close_spread": float(merged.spread_close.median()),
        "bid_sha256": _sha256(bid_path), "ask_sha256": _sha256(ask_path),
    }
    return merged, report

def _sha256(path: str | Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def resample_bid_ask(frame: pd.DataFrame, timeframe: str = "5min") -> pd.DataFrame:
    """Aggregate aligned M1 bars; output only complete bins with all expected rows."""
    if timeframe not in {"5min"}:
        raise ValueError("Only 5min aggregation is currently supported")
    x = frame.set_index("timestamp").sort_index()
    aggregations = {}
    for side in ("bid", "ask"):
        for col, op in (("open", "first"), ("high", "max"), ("low", "min"), ("close", "last")):
            aggregations[f"{col}_{side}"] = op
    out = x.resample(timeframe, label="left", closed="left").agg(aggregations)
    counts = x["close_bid"].resample(timeframe, label="left", closed="left").count()
    out = out[counts == 5].dropna().reset_index()
    out["spread_close"] = out.close_ask - out.close_bid
    return out

def write_manifest(report: dict, path: str | Path) -> None:
    Path(path).write_text(json.dumps(report, indent=2), encoding="utf-8")
