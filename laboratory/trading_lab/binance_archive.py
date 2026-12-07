"""Offline-testable Binance Spot monthly Kline archive adapter; no orders or API keys."""
from __future__ import annotations
from io import BytesIO
from pathlib import Path
import hashlib
import json
import re
import urllib.error
import urllib.request
import zipfile
import pandas as pd
from .quality import normalize_timeframe, normalize_symbol, analyze_quality
from .data import load_ohlcv

HOST = "https://data.binance.vision"
INTERVAL_MS = {"1m": 60000, "3m": 180000, "5m": 300000, "15m": 900000,
               "30m": 1800000, "1h": 3600000, "4h": 14400000, "1d": 86400000}
COLUMNS = ("open_time open high low close volume close_time quote_volume trades "
           "taker_buy_base_volume taker_buy_quote_volume ignore").split()
MAX_ZIP_BYTES = 35_000_000
MAX_CSV_BYTES = 150_000_000

class ArchiveError(ValueError):
    pass

def monthly_url(symbol: str, timeframe: str, year: int, month: int) -> str:
    symbol = normalize_symbol(symbol)
    tf = normalize_timeframe(timeframe)
    if not re.fullmatch("[A-Z0-9]{5,25}", symbol):
        raise ArchiveError("Invalid Binance symbol")
    if tf not in INTERVAL_MS or not 2017 <= year <= 2100 or not 1 <= month <= 12:
        raise ArchiveError("Unsupported Binance interval/date (weekly not certified)")
    name = f"{symbol}-{tf}-{year:04d}-{month:02d}.zip"
    return f"{HOST}/data/spot/monthly/klines/{symbol}/{tf}/{name}"

def _unit(values) -> str:
    numbers = pd.to_numeric(values, errors="raise").astype("int64")
    if numbers.empty:
        raise ArchiveError("Empty archive")
    if numbers.between(10**12, 10**14).all():
        return "ms"
    if numbers.between(10**15, 10**17).all():
        return "us"
    raise ArchiveError("Mixed or invalid epoch timestamp units")

def parse_monthly_zip(blob: bytes, *, symbol: str, timeframe: str,
                      year: int, month: int) -> pd.DataFrame:
    """Normalize open-time candles to UTC bar-completion time; reject invalid archives."""
    monthly_url(symbol, timeframe, year, month)
    tf = normalize_timeframe(timeframe)
    if len(blob) > MAX_ZIP_BYTES:
        raise ArchiveError("Archive too large")
    try:
        with zipfile.ZipFile(BytesIO(blob)) as z:
            members = [i for i in z.infolist() if not i.is_dir()]
            if (len(members) != 1 or not members[0].filename.endswith(".csv")
                    or members[0].file_size > MAX_CSV_BYTES):
                raise ArchiveError("Expected one size-bounded CSV member")
            with z.open(members[0]) as f:
                raw = pd.read_csv(f, header=None)
    except (zipfile.BadZipFile, EOFError) as e:
        raise ArchiveError("Invalid ZIP") from e
    if raw.shape[1] != len(COLUMNS) or raw.empty:
        raise ArchiveError("Invalid Kline fields")
    raw.columns = COLUMNS
    unit = _unit(raw.open_time)
    if _unit(raw.close_time) != unit:
        raise ArchiveError("Mismatched timestamp units")
    start = pd.to_datetime(raw.open_time.astype("int64"), unit=unit, utc=True)
    end = pd.to_datetime(raw.close_time.astype("int64"), unit=unit, utc=True)
    duration = pd.Timedelta(milliseconds=INTERVAL_MS[tf])
    resolution = pd.Timedelta(milliseconds=1) if unit == "ms" else pd.Timedelta(microseconds=1)
    if not (end == start + duration - resolution).all():
        raise ArchiveError("Invalid candle duration")
    if not ((start.dt.year == year) & (start.dt.month == month)).all():
        raise ArchiveError("Candle outside archive month")
    bars = raw[["open", "high", "low", "close", "volume"]].copy()
    bars.insert(0, "timestamp", start + duration)
    if bars.timestamp.duplicated().any() or not bars.timestamp.is_monotonic_increasing:
        raise ArchiveError("Duplicate/unsorted candles")
    return bars

def verify_checksum(blob: bytes, checksum_text: str, filename: str) -> str:
    wanted = hashlib.sha256(blob).hexdigest()
    found = False
    for line in checksum_text.splitlines():
        m = re.fullmatch(r"\s*([a-fA-F0-9]{64})\s+\*?([^\s]+)\s*", line)
        if m and m.group(2) == filename:
            found = True
            if m.group(1).lower() != wanted:
                raise ArchiveError("SHA256 mismatch")
    if not found:
        raise ArchiveError("Matching checksum filename not found")
    return wanted

def download_monthly(symbol: str, timeframe: str, year: int, month: int,
                     *, timeout: int = 20) -> tuple[bytes, dict]:
    """Opt-in public GET: fail closed if official ZIP/checksum are unavailable."""
    url = monthly_url(symbol, timeframe, year, month)
    def get(address, limit):
        req = urllib.request.Request(address, headers={"User-Agent": "FreeTradingLab/0.4"})
        with urllib.request.urlopen(req, timeout=timeout) as response:
            data = response.read(limit + 1)
        if len(data) > limit:
            raise ArchiveError("Response exceeds size limit")
        return data
    try:
        data = get(url, MAX_ZIP_BYTES)
        check = get(url + ".CHECKSUM", 20_000).decode("utf-8")
        digest = verify_checksum(data, check, url.rsplit("/", 1)[-1])
    except (urllib.error.URLError, TimeoutError, UnicodeError) as e:
        raise ArchiveError("Archive unavailable/checksum inaccessible: " + str(e)) from e
    return data, {"url": url, "sha256": digest, "checksum_verified": True}

def ingest_monthly(symbol: str, timeframe: str, year: int, month: int,
                   *, output_dir: str | Path, as_of: str) -> dict:
    """Save completed and validated bars with source/coverage audit metadata."""
    cutoff = pd.Timestamp(as_of)
    if cutoff.tzinfo is None:
        raise ArchiveError("as_of must include timezone")
    blob, source = download_monthly(symbol, timeframe, year, month)
    df = parse_monthly_zip(blob, symbol=symbol, timeframe=timeframe, year=year, month=month)
    df = df[df.timestamp <= cutoff.tz_convert("UTC")]
    if df.empty:
        raise ArchiveError("No completed bars at as_of")
    dest = Path(output_dir)
    dest.mkdir(parents=True, exist_ok=True)
    base = f"{normalize_symbol(symbol)}-{normalize_timeframe(timeframe)}-{year:04d}-{month:02d}"
    path = dest / (base + ".csv")
    df.to_csv(path, index=False, date_format="%Y-%m-%dT%H:%M:%S.%f%z")
    checked, coverage = load_ohlcv(path, as_of=as_of, symbol=normalize_symbol(symbol),
                                    market="crypto", source="Binance Spot Public Data",
                                    timeframe=normalize_timeframe(timeframe))
    quality = analyze_quality(checked, timeframe=timeframe, market="crypto", continuous=True)
    report = {"source": source, "coverage": coverage, "quality": quality,
              "research_only": True}
    (dest / (base + ".json")).write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report
