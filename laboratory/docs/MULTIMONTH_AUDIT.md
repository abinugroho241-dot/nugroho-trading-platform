# Multi-month historical data verification — v0.5

Module: `trading_lab.history`. Defaults to strict mode: every requested official monthly ZIP and SHA-256 checksum must validate. Rejects missing months, duplicate or unsorted timestamps, and data gaps. Optional `allow_incomplete=True` reports missing months and gaps but **never** marks the data backtest-ready. It never interpolates candles.

All bar timestamps are UTC **bar closing times**, not source opening times. The requested `as_of` is an inclusive close-time cutoff. Source coverage is measured by the actual first and last validated bar, not calendar labels.

For a 20-year rolling history, the target period must be computed from the test date, then fetched and verified. BTCUSDT was not trading 20 years ago; missing archives must be stated, not invented. A 3-month source probe does **not** certify 20 years or supply a financial performance result.

`laboratory/scripts/history_probe.py` retrieves official January–March 2024 daily BTCUSDT spot archives (3 complete archives), validates checksums and writes only `audit_report.json` to a short-lived GitHub Actions artifact. Raw CSV data stays inside the ephemeral runner and is not committed to GitHub.

Remaining before historical data is generally validated: venue-specific market calendars for non-24/7 instruments, robust source reconciliation, corporate actions and futures rolls, historical spreads/commissions/slippage, exchange listing history, delisting coverage, and price accuracy checks.

No strategy, backtest or orders are implemented here.
