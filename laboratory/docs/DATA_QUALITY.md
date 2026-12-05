# Laboratory v0.3 — quality and normalization

Research only. `trading_lab.quality` normalizes nine supported timeframes and recognized markets/symbols, fingerprints OHLCV data using SHA-256, detects irregular intervals, identifies large close-to-close moves and reports missing volume.

For continuous 24/7 cryptocurrency streams, `analyze_quality(df, timeframe='5m', market='crypto', continuous=True)` estimates missing bars from time gaps. For stocks, futures, forex, indexes and other session markets, **no bar-count claim is made** until a trusted venue-specific trading calendar is implemented. Weekly bar boundaries are not certified.

Flags never insert, remove or modify candles. Large price jumps are warnings, not assumed errors. Provenance, correct interval alignment, corporate actions, holidays, splits, rolls, bid/ask historical costs and actual 20-year source coverage remain unresolved.

Run: `cd laboratory && PYTHONPATH=. python -m unittest discover -s tests -v`.

No real market ingestion, strategy backtest or live execution is included.
