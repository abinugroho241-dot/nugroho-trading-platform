"""Import the Sepaul Research XAU/USD M1 archive used by the NTP preview."""
from __future__ import annotations

import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

import pandas as pd

from .data import DataQualityError, load_ohlcv
from .quality import analyze_quality

SOURCE = "https://github.com/sepaulresearch/market-datasets"
REVISION = "8a133f5bf704babc4633ed76afb4e9a85aa184ae"
ARCHIVE_URL = (
    f"https://raw.githubusercontent.com/sepaulresearch/market-datasets/{REVISION}"
    "/data/xauusd/xauusd_raw_spread_multitf.zip"
)
ARCHIVE_SHA256 = "ef24df726a5bf132f2e481bbb2b68a0a2fc446399a4129607ada50f1252dc2c8"
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"
ATTRIBUTION = "Mikael Bradford S. R. Sepaul, Sepaul Research Empirical Market Datasets (2026)"
YEARS = range(2021, 2026)
MAX_ARCHIVE_BYTES = 65 * 1024 * 1024
MAX_MEMBER_BYTES = 150 * 1024 * 1024
HEADER = ("time", "open", "high", "low", "close", "tick_volume", "spread", "real_volume")


NATIVE_INTERVALS = {"m1": 1, "m5": 5, "m10": 10, "m15": 15, "m30": 30, "h1": 60}


def verify_archive(blob: bytes) -> None:
    if len(blob) > MAX_ARCHIVE_BYTES or hashlib.sha256(blob).hexdigest() != ARCHIVE_SHA256:
        raise DataQualityError("Sepaul archive size or SHA-256 does not match the pinned source")


def read_native_member(archive: ZipFile, interval: str) -> pd.DataFrame:
    name = f"xauusd_{interval}.csv"
    members = [entry for entry in archive.infolist() if entry.filename == name]
    if len(members) != 1 or not 0 < members[0].file_size <= MAX_MEMBER_BYTES:
        raise DataQualityError(f"Expected one size-bounded {name} member")
    with archive.open(members[0]) as member:
        raw = pd.read_csv(member, dtype={"time": "string"})
    if tuple(raw.columns) != HEADER or raw.empty or raw.time.isna().any():
        raise DataQualityError(f"Unexpected Sepaul schema, empty file or missing timestamp: {name}")
    return raw


def parse_m1_year(blob: bytes, year: int) -> pd.DataFrame:
    """Filter on UTC bar-open year, then timestamp each candle at completion."""
    if year not in YEARS:
        raise DataQualityError("NTP yearly archive supports 2021–2025")
    verify_archive(blob)
    with ZipFile(BytesIO(blob)) as archive:
        raw = read_native_member(archive, "m1")

    selected = raw.loc[raw.time.str.startswith(f"{year}-")]
    if selected.empty:
        raise DataQualityError("No XAU/USD M1 observations for the selected year")
    opened = pd.to_datetime(selected.time, format="%Y-%m-%d %H:%M:%S", utc=True)
    if (not opened.dt.year.eq(year).all() or not opened.eq(opened.dt.floor("min")).all()
            or not opened.is_monotonic_increasing or opened.duplicated().any()):
        raise DataQualityError("Invalid M1 grid, duplicate or unordered timestamps")
    ticks = pd.to_numeric(selected.tick_volume, errors="raise")
    if ticks.isna().any() or not (ticks.ge(0) & ticks.mod(1).eq(0)).all():
        raise DataQualityError("Tick volume must be a nonnegative integer")

    bars = selected.loc[:, ["open", "high", "low", "close"]].copy()
    bars.insert(0, "timestamp", opened + pd.Timedelta(minutes=1))
    bars["volume"] = ticks
    return bars


def ingest_m1_year(year: int, output_dir: Path, *, archive_path: Path | None = None) -> dict:
    """Download or read the pinned ZIP and export a lab CSV and provenance manifest."""
    if year not in YEARS:
        raise DataQualityError("NTP yearly archive supports 2021–2025")
    output_dir = Path(output_dir)
    if output_dir.exists():
        raise FileExistsError(output_dir)
    if archive_path is None:
        with urlopen(ARCHIVE_URL, timeout=45) as response:
            blob = response.read(MAX_ARCHIVE_BYTES + 1)
    else:
        with archive_path.open("rb") as archive:
            blob = archive.read(MAX_ARCHIVE_BYTES + 1)
    bars = parse_m1_year(blob, year)
    data_config = {
        "as_of": f"{year + 1}-01-01T00:00:00Z",
        "symbol": "XAUUSD",
        "market": "gold",
        "source": ATTRIBUTION,
        "timeframe": "1m",
        "price_basis": "bid",
    }
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output_dir.parent) as temporary:
        staging = Path(temporary) / "dataset"
        staging.mkdir()
        path = staging / "bars.csv"
        bars.to_csv(path, index=False, date_format="%Y-%m-%dT%H:%M:%SZ")
        checked, coverage = load_ohlcv(path, **data_config)
        if len(checked) != len(bars):
            raise DataQualityError("Laboratory loader did not retain every selected candle")
        report = {
            "source": SOURCE, "revision": REVISION, "archive_url": ARCHIVE_URL,
            "archive_sha256": ARCHIVE_SHA256, "license": "CC BY 4.0",
            "license_url": LICENSE_URL, "attribution": ATTRIBUTION,
            "bar_open_year": year, "research_only": True,
            "transformations": [
                "Filter UTC bar opens by year and shift timestamps to bar close (+1 minute).",
                "Export bid OHLC and map tick_volume to volume.",
                "Omit spread points and real_volume. No ask prices or missing bars imputed.",
            ],
            "execution_limitations": [
                "Indicative OTC CFD bid OHLC; no historical bid/ask execution is available.",
                "Tick volume counts quote updates. Session calendar and broker costs require separate evidence.",
            ],
            "data": data_config, "coverage": coverage,
            "quality": analyze_quality(checked, timeframe="1m", market="gold"),
            "csv_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }
        (staging / "manifest.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        staging.rename(output_dir)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("year", type=int, choices=YEARS)
    parser.add_argument("output", type=Path)
    parser.add_argument("--archive", type=Path, help="Use a local copy of the pinned ZIP")
    args = parser.parse_args()
    report = ingest_m1_year(args.year, args.output, archive_path=args.archive)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
