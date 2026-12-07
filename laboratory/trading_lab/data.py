"""Causal research data ingestion, validation and rolling-window reporting.

Timestamp is UTC and must represent the time at which a bar is complete.
No forward-fill, fabricated candles, or unannounced duplicate resolution.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import json
import math
import pandas as pd

REQUIRED = ('timestamp', 'open', 'high', 'low', 'close')

class DataQualityError(ValueError):
    """Dataset violates mandatory OHLCV integrity requirements."""

def _read(path: str | Path) -> pd.DataFrame:
    path = Path(path)
    ext = path.suffix.lower()
    if ext == '.csv':
        return pd.read_csv(path)
    if ext == '.json':
        raw = json.loads(path.read_text(encoding='utf-8'))
        return pd.DataFrame(raw['data'] if isinstance(raw, dict) and 'data' in raw else raw)
    if ext == '.parquet':
        return pd.read_parquet(path)
    raise ValueError(f'Unsupported data format: {ext}')

def rolling_coverage(start: pd.Timestamp, end: pd.Timestamp, as_of: datetime | str, years: int = 20) -> dict:
    """Report coverage, without implying continuity between endpoints."""
    if years < 1:
        raise ValueError('years must be positive')
    cutoff = pd.Timestamp(as_of)
    if cutoff.tzinfo is None:
        raise DataQualityError('as_of must be timezone-aware')
    cutoff = cutoff.tz_convert('UTC')
    lower = cutoff - pd.DateOffset(years=years)
    start, end = pd.Timestamp(start).tz_convert('UTC'), pd.Timestamp(end).tz_convert('UTC')
    complete = start <= lower and end >= cutoff
    return {
        'target_start_utc': lower.isoformat(),
        'target_end_utc': cutoff.isoformat(),
        'twenty_year_data': 'AVAILABLE_BY_ENDPOINTS_ONLY' if complete else 'NOT AVAILABLE',
        'actual_start_utc': start.isoformat(),
        'actual_end_utc': end.isoformat(),
        'note': 'Endpoint coverage alone does not prove continuity or market-session completeness.'
    }

def load_ohlcv(path: str | Path, *, as_of: datetime | str, symbol: str, market: str,
               source: str, timeframe: str, timezone_name: str = 'UTC',
               years: int = 20, price_basis: str = "unspecified") -> tuple[pd.DataFrame, dict]:
    """Load and strictly validate candles, never rewriting suspicious records.

    Source timestamps must be explicit timezone-aware ISO strings or tz-aware datetimes.
    An absent volume column becomes NA, never a fictitious zero.
    """
    if price_basis not in ("unspecified", "bid", "ask", "midpoint", "trade"):
        raise DataQualityError("Unsupported OHLC price basis")
    df = _read(path).copy()
    df.columns = [str(x).strip().lower() for x in df.columns]
    if df.columns.duplicated().any():
        raise DataQualityError('Duplicate column names')
    absent = set(REQUIRED) - set(df.columns)
    if absent:
        raise DataQualityError(f'Missing mandatory fields: {sorted(absent)}')
    if df.empty:
        raise DataQualityError('Empty dataset')
    if any(pd.Timestamp(x).tzinfo is None for x in df['timestamp']):
        raise DataQualityError('Timestamps must contain an explicit timezone')
    try:
        df['timestamp'] = pd.to_datetime(df['timestamp'], utc=True, errors='raise')
    except (TypeError, ValueError) as exc:
        raise DataQualityError(f'Invalid timestamps: {exc}') from exc
    if df['timestamp'].isna().any():
        raise DataQualityError('Null timestamps')
    for col in ('open', 'high', 'low', 'close'):
        df[col] = pd.to_numeric(df[col], errors='coerce')
    if df[list(REQUIRED[1:])].isna().any().any():
        raise DataQualityError('Non-numeric or missing OHLC values')
    if 'volume' not in df:
        df['volume'] = pd.NA
    else:
        supplied = df.volume.notna()
        df['volume'] = pd.to_numeric(df['volume'], errors='coerce')
        if (supplied & df.volume.isna()).any():
            raise DataQualityError('Non-numeric supplied volume')
    if not df[list(REQUIRED[1:])].apply(lambda col: col.map(math.isfinite)).all().all():
        raise DataQualityError('Nonfinite OHLC prices')
    if not df.volume.dropna().map(math.isfinite).all():
        raise DataQualityError('Nonfinite volume')
    signed_futures = str(market).strip().lower() == 'futures'
    if not signed_futures and (df[list(REQUIRED[1:])] <= 0).any().any():
        raise DataQualityError('Nonpositive OHLC prices')
    bad = ((df.high < df.low) | (df.high < df[['open','close']].max(axis=1)) |
           (df.low > df[['open','close']].min(axis=1)))
    if bad.any():
        raise DataQualityError(f'{int(bad.sum())} malformed OHLC candles')
    if (df.volume.dropna() < 0).any():
        raise DataQualityError('Negative volume')
    duplicates = int(df.timestamp.duplicated().sum())
    if duplicates:
        raise DataQualityError(f'{duplicates} duplicate timestamps; resolve from source before backtest')
    if not df.timestamp.is_monotonic_increasing:
        raise DataQualityError('Candle timestamps are not increasing')
    cutoff = pd.Timestamp(as_of)
    if cutoff.tzinfo is None:
        raise DataQualityError('as_of must be timezone-aware')
    cutoff = cutoff.tz_convert('UTC')
    window_start = cutoff - pd.DateOffset(years=years)
    df = df.loc[(df.timestamp >= window_start) & (df.timestamp <= cutoff)].copy()
    if df.empty:
        raise DataQualityError('No records in rolling target window')
    limitations = []
    if signed_futures and (df[list(REQUIRED[1:])] <= 0).any().any():
        limitations.append('Signed futures prices preserved for audit; percentage-return engines require positive prices')
    if df.volume.isna().any():
        limitations.append('Volume missing in some or all candles')
    span = rolling_coverage(df.timestamp.iloc[0], df.timestamp.iloc[-1], cutoff, years)
    if span['twenty_year_data'] == 'NOT AVAILABLE':
        limitations.append('20-year coverage unavailable; actual window shorter')
    limitations.append('Exchange calendar, session gaps, abnormal outliers and source provenance require independent verification')
    report = {'symbol': symbol, 'market': market, 'source': source,
              'timeframe': timeframe, 'source_timezone': timezone_name,
              'timestamp_semantics': 'bar_close_utc', 'price_basis': price_basis, 'rows': len(df),
              'duplicates': 0, 'missing_volume': int(df.volume.isna().sum()),
              'limitations': limitations, **span}
    columns = ['timestamp','open','high','low','close','volume']
    quote_columns = [f'{side}_{field}' for side in ('bid','ask') for field in REQUIRED[1:]]
    if all(col in df for col in quote_columns):
        columns.extend(quote_columns)
    return df[columns].reset_index(drop=True), report
