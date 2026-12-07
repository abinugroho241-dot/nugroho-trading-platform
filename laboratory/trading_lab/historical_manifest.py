"""Build auditable XAUUSD research datasets from pinned Sepaul M1; no imputation."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile
import pandas as pd
from .sepaul_archive import (verify_archive, read_native_member, SOURCE, REVISION,
                             ARCHIVE_SHA256, LICENSE_URL, ATTRIBUTION, MAX_ARCHIVE_BYTES)
from .sepaul_audit import audit_native_bars
from .data import load_ohlcv, DataQualityError

WIDTHS = {"M1": 1, "M3": 3, "M5": 5, "M15": 15, "M30": 30,
          "H1": 60, "H4": 240, "D1": 1440, "W1": 10080}
START = pd.Timestamp("2021-01-01", tz="UTC")
END = pd.Timestamp("2026-01-01", tz="UTC")

def aggregate(bars, minutes):
    """UTC fixed windows (weekly Monday); retain full windows only for intraday.
    Daily/weekly observed-session bars are diagnostic, not calendar certified.
    Input timestamps are opens; output timestamps are closes.
    """
    rule = f"{minutes}min"
    r = bars.set_index("time").resample(rule, origin=pd.Timestamp("1970-01-05", tz="UTC"),
                                        label="left", closed="left")
    out = r.agg(open=("open", "first"), high=("high", "max"), low=("low", "min"),
                close=("close", "last"), volume=("tick_volume", "sum"),
                observed_minutes=("close", "count"))
    out = out[out.observed_minutes.gt(0)].copy()
    partial = int(out.observed_minutes.lt(minutes).sum())
    if minutes < 1440:
        out = out[out.observed_minutes.eq(minutes)].copy()
    out.index = out.index + pd.Timedelta(minutes=minutes)
    out = out[(out.index <= END) & (out.index - pd.Timedelta(minutes=minutes) >= START)]
    return out.rename_axis("timestamp").reset_index(), partial

def build(archive, output):
    with open(archive, "rb") as f:
        verify_archive(f.read(MAX_ARCHIVE_BYTES + 1))
    with ZipFile(archive) as z:
        raw = read_native_member(z, "m1")
    raw["time"] = pd.to_datetime(raw.time, format="%Y-%m-%d %H:%M:%S", utc=True)
    raw = raw[(raw.time >= START) & (raw.time < END)].copy()
    audit = audit_native_bars(raw.assign(time=raw.time.dt.strftime("%Y-%m-%d %H:%M:%S")), 1)
    if any(audit[k] for k in ("duplicates","out_of_order","off_grid","invalid_ohlc","invalid_tick_volume")):
        raise DataQualityError("M1 integrity failure")
    output.mkdir(parents=True, exist_ok=False)
    result = {"source": SOURCE, "revision": REVISION, "archive_sha256": ARCHIVE_SHA256,
              "license_url": LICENSE_URL, "attribution": ATTRIBUTION,
              "upstream_broker_rights_independently_verified": False,
              "target_start": str(START), "target_end_exclusive": str(END),
              "calendar_verified": False, "certified_missing_bars": None,
              "price_basis": "bid", "timestamp_basis": "bar_close_utc",
              "annual_m1": {str(y): audit["yearly_rows"].get(str(y), None) for y in range(START.year, END.year)},
              "m1_quality": audit, "timeframes": {}, "full_coverage_passed": False}
    for name, width in WIDTHS.items():
        frame, partial = aggregate(raw, width)
        path = output / f"{name}.csv"
        frame.drop(columns="observed_minutes").to_csv(path, index=False, date_format="%Y-%m-%dT%H:%M:%SZ")
        checked, _ = load_ohlcv(path, as_of=END, symbol="XAUUSD", market="gold", source=ATTRIBUTION,
                               timeframe={1:"1m",3:"3m",5:"5m",15:"15m",30:"30m",60:"1h",240:"4h",1440:"1d",10080:"1w"}[width], price_basis="bid")
        if len(checked) != len(frame):
            raise DataQualityError("Loader count mismatch")
        result["timeframes"][name] = {"rows": len(frame), "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "partial_observed_windows": partial, "calendar_certified": False,
            "policy": "complete UTC windows only" if width < 1440 else "observed session only; diagnostic",
            "first_close": str(frame.timestamp.min()), "last_close": str(frame.timestamp.max())}
    (output / "DATA_MANIFEST.json").write_text(json.dumps(result, indent=2, allow_nan=False)+"\n")
    return result

if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("output", type=Path)
    a=p.parse_args()
    build(a.archive,a.output)
