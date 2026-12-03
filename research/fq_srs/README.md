# FQ-SRS V1.0 — Research Foundation

FQ-SRS is a free, reproducible research workspace for testing XAUUSD scalping hypotheses. It is a research/backtesting project, not a signal service and not an automated live-trading system.

## Current milestone

- Python environment diagnostics
- Streaming SHA-256 file verification
- OHLC schema and integrity audit
- Automated tests through GitHub Actions

## Run locally or in any Python environment

```bash
python -m pip install -e ".[dev]"
python -m fqsrs.diagnostics
pytest
```

## Data policy

No market data is bundled or presumed available. A dataset must be supplied or obtained from a documented public source, and its licensing, symbol definition, timezone, bid/ask basis, timeframe, coverage, and hash must be recorded before research begins. OHLC bars alone do not establish tick-level execution quality.

## Research safeguards

- Preserve original source rows; report anomalies rather than silently deleting them.
- Use UTC timestamps and explicitly audit duplicates and ordering.
- Include spread, commission, slippage, and conservative intrabar execution assumptions in later backtests.
- Keep development, validation, and final holdout periods separate.
- Correct for multiple testing when many strategy variants are evaluated.
- Never interpret a backtest as a guarantee of future profitability.

## Current limitations

This milestone does not download XAUUSD data, run strategy backtests, or establish a trading edge. Those stages require a verified dataset and separately reviewed execution assumptions.
