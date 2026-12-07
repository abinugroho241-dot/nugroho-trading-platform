# Trading laboratory, research-only v0.2

This package is independent of trading execution and contains no broker adapter.

`load_ohlcv(path, as_of=tz_aware_datetime, symbol=..., market=..., source=..., timeframe=...)` reads CSV/JSON/Parquet, checks OHLC integrity, refuses duplicate/non-monotonic or timezone-naive timestamps and never fabricates missing volume. Missing data, exchange calendars and abnormal outlier classification remain **not implemented**; no data-quality score is certified yet. Timestamps denote completed candles, not their opening time. Research input must satisfy that convention.

The rolling window is the preceding 20 *calendar* years, restricted to known bars; endpoints alone do not prove full coverage. A real feed must disclose actual history and market-session gaps. No market data, backtest or profitability verdict has been produced.

Run: `python -m unittest discover -s tests -v` inside the laboratory directory with installed pandas. Parquet additionally requires pyarrow. The repository's existing Next.js application remains untouched. Do not commit proprietary data or secrets.
