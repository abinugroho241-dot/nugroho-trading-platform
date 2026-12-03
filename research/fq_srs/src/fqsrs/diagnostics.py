"""Environment and OHLC dataset diagnostics for FQ-SRS."""

from __future__ import annotations

import hashlib
import json
import os
import platform
import shutil
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import scipy


def environment_report() -> dict[str, Any]:
    """Return a JSON-serializable report of the Python research environment."""
    usage = shutil.disk_usage(Path.cwd())
    try:
        import psutil  # type: ignore
        memory = {
            "total_bytes": int(psutil.virtual_memory().total),
            "available_bytes": int(psutil.virtual_memory().available),
        }
    except ImportError:
        memory = {"available": False, "note": "psutil not installed; RAM probe skipped"}

    return {
        "project": "FQ-SRS",
        "version": "0.1.0",
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "libraries": {
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "scipy": scipy.__version__,
        },
        "memory": memory,
        "disk": {
            "total_bytes": int(usage.total),
            "free_bytes": int(usage.free),
        },
        "execution_test": bool(np.isfinite(np.array([1.0, 2.0, 3.0])).all()),
    }


def sha256_file(path: str | Path, chunk_size: int = 1024 * 1024) -> str:
    """Compute a streaming SHA-256 digest for a file."""
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(chunk_size), b""):
            digest.update(chunk)
    return digest.hexdigest()


def audit_ohlc_frame(frame: pd.DataFrame) -> dict[str, Any]:
    """Audit OHLCV-like rows without silently repairing the source data.

    Required columns: timestamp, open, high, low, close.
    Timestamp must parse as UTC. Duplicate and non-monotonic timestamps
    are reported, not dropped or reordered.
    """
    required = ["timestamp", "open", "high", "low", "close"]
    missing_columns = [column for column in required if column not in frame.columns]
    if missing_columns:
        return {
            "valid_schema": False,
            "missing_columns": missing_columns,
            "row_count": int(len(frame)),
        }

    data = frame.copy()
    ts = pd.to_datetime(data["timestamp"], utc=True, errors="coerce")
    numeric = data[["open", "high", "low", "close"]].apply(
        pd.to_numeric, errors="coerce"
    )
    finite = np.isfinite(numeric.to_numpy(dtype=float)).all(axis=1)
    bad_ohlc = (
        (numeric["high"] < numeric[["open", "close", "low"]].max(axis=1))
        | (numeric["low"] > numeric[["open", "close", "high"]].min(axis=1))
        | (numeric["high"] < numeric["low"])
    )
    return {
        "valid_schema": True,
        "row_count": int(len(data)),
        "invalid_timestamps": int(ts.isna().sum()),
        "duplicate_timestamps": int(ts.duplicated(keep=False).sum()),
        "monotonic_timestamps": bool(ts.dropna().is_monotonic_increasing),
        "non_finite_ohlc_rows": int((~finite).sum()),
        "invalid_ohlc_rows": int(bad_ohlc.fillna(True).sum()),
        "first_timestamp_utc": None if ts.dropna().empty else ts.min().isoformat(),
        "last_timestamp_utc": None if ts.dropna().empty else ts.max().isoformat(),
        "source_rows_preserved": True,
    }


def main() -> None:
    print(json.dumps(environment_report(), indent=2))


if __name__ == "__main__":
    main()
