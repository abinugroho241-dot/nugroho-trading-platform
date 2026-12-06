"""Produce coverage and quality evidence from the pinned NTP source ZIP."""
from __future__ import annotations

import argparse
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd

from .sepaul_archive import (
    ARCHIVE_SHA256, ARCHIVE_URL, ATTRIBUTION, LICENSE_URL, MAX_ARCHIVE_BYTES,
    NATIVE_INTERVALS, REVISION, SOURCE, read_native_member, verify_archive,
)


def audit_native_bars(raw: pd.DataFrame, minutes: int) -> dict:
    """Count observations on the provider's UTC opening-time grid."""
    opened = pd.to_datetime(raw.time, format="%Y-%m-%d %H:%M:%S", utc=True, errors="raise")
    width = pd.Timedelta(minutes=minutes)
    deltas = opened.diff()
    gaps = deltas.gt(width)
    prices = raw[["open", "high", "low", "close"]].apply(pd.to_numeric, errors="coerce")
    # Price jumps are flagged for review. No prices are repaired or discarded.
    invalid = (
        ~np.isfinite(prices).all(axis=1)
        | prices.le(0).any(axis=1)
        | prices.high.lt(prices[["open", "low", "close"]].max(axis=1))
        | prices.low.gt(prices[["open", "close"]].min(axis=1))
    )
    spread = pd.to_numeric(raw.spread, errors="coerce")
    ticks = pd.to_numeric(raw.tick_volume, errors="coerce")
    month = opened.dt.strftime("%Y-%m")
    months = pd.period_range(month.min(), month.max(), freq="M").astype(str)
    observed = month.value_counts().reindex(months, fill_value=0)
    gap_starts = month[gaps].value_counts().reindex(months, fill_value=0)
    years = month.str[:4].value_counts().sort_index()
    jumps = prices.close.pct_change(fill_method=None).abs()
    return {
        "rows": len(raw),
        "first_open_utc": opened.min().isoformat(),
        "last_open_utc": opened.max().isoformat(),
        "last_close_utc": (opened.max() + width).isoformat(),
        "duplicates": int(opened.duplicated().sum()),
        "out_of_order": int(deltas.lt(pd.Timedelta(0)).sum()),
        "off_grid": int(opened.ne(opened.dt.floor(width)).sum()),
        "invalid_ohlc": int(invalid.sum()),
        "invalid_tick_volume": int((~np.isfinite(ticks) | ticks.lt(0) | ticks.mod(1).ne(0)).sum()),
        "invalid_spread_points": int((~np.isfinite(spread) | spread.lt(0) | spread.mod(1).ne(0)).sum()),
        "zero_spread_points": int(spread.eq(0).sum()),
        "long_intervals": int(gaps.sum()),
        "largest_interval_minutes": int(deltas.max() / pd.Timedelta(minutes=1)) if len(raw) > 1 else None,
        "close_jumps_over_1_pct": int(jumps.gt(0.01).sum()),
        "close_jumps_over_5_pct": int(jumps.gt(0.05).sum()),
        "yearly_rows": years.to_dict(),
        "monthly_rows": observed.to_dict(),
        "monthly_long_intervals_by_later_open": gap_starts.to_dict(),
    }


def audit_archive(blob: bytes) -> dict:
    verify_archive(blob)
    with ZipFile(BytesIO(blob)) as archive:
        intervals = {
            name.upper(): audit_native_bars(read_native_member(archive, name), minutes)
            for name, minutes in NATIVE_INTERVALS.items()
        }
    return {
        "source": SOURCE, "revision": REVISION, "archive_url": ARCHIVE_URL,
        "sha256": ARCHIVE_SHA256, "license_url": LICENSE_URL, "attribution": ATTRIBUTION,
        "price_basis": "bid", "timestamp_basis": "bar_open_utc",
        "intervals": intervals, "calendar_verified": False, "certified_missing_bars": None,
        "limitations": [
            "UTC timestamps do not require daylight-saving conversion.",
            "Long intervals can include market closures. Broker sessions, holidays and DST rules are unavailable.",
            "The archive has spread points but supplies no ask OHLC or execution-quality history.",
            "Publisher declares CC BY 4.0. Original broker and its feed contract are undisclosed.",
            "2026 ends on October 1 and is partial. No observations before 2021.",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    with args.archive.open("rb") as source:
        report = audit_archive(source.read(MAX_ARCHIVE_BYTES + 1))
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
