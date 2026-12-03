# FQ-SRS Dataset Policy — XAUUSD 2004–2026

## Research decision

The target research dataset is XAUUSD M1 bid and ask candles from 2004-01-01 through the latest date in 2026 that the source can actually deliver and that passes validation. The calendar-year label 2004–2026 is a target window, not a claim that every candle exists or is usable.

M5 is a derived dataset built only from validated M1 data. Do not independently mix M1 and M5 sources unless a separate source-consistency audit is documented.

## Four separate states

1. Source availability — the provider appears to offer the instrument/timeframe for the requested interval.
2. Downloaded — bid and ask files were retrieved and stored, with exact request parameters and retrieval timestamp.
3. Validated — schema, timestamps, OHLC, bid/ask alignment, spread, missing intervals, duplicates, and file hashes have been checked.
4. Backtest eligible — validated data has passed acceptance criteria and is included in a frozen dataset manifest.

Never treat one state as proof of the next.

## Collection strategy

- Use pilot windows first, including a recent period and at least one older period.
- The current GitHub Actions downloader validates a maximum of 31 calendar days per run. Collect in bounded chunks, preferably monthly; split further if a run fails.
- Record every requested interval as a half-open UTC range [start, end) in the manifest, and verify actual output timestamps against that range.
- Download bid and ask separately. Do not substitute one side or infer missing bid/ask values.
- Preserve raw provider files unchanged. Store normalized and derived data separately.
- Resume only missing or failed chunks; do not overwrite an accepted raw chunk without recording a new version and hashes.
- The 2026 endpoint must be the latest fully available date confirmed by the provider and download, not an assumed year-end date.

## Minimum validation per chunk

- Confirm files exist, are nonempty, have expected columns, and contain parseable numeric values.
- Parse UTC timestamps; check ordering and duplicates.
- Check OHLC constraints: high >= max(open, close), low <= min(open, close), and high >= low.
- Align bid and ask timestamps; report mismatches rather than silently dropping them.
- Compute spread as ask minus bid for comparable prices; flag negative, zero, extreme, and missing spreads.
- Assess missing candles against the instrument trading calendar and session breaks; do not assume 1,440 candles per calendar day.
- Record row counts, first/last timestamps, missing/duplicate counts, anomaly counts, source/tool version, request parameters, retrieval time, and SHA-256 for each raw file.

## Dataset acceptance and freezing

A successful download command alone does not make a chunk accepted. Quantify all anomalies and resolve or document them. Build a manifest covering every requested chunk, including unavailable periods and failures. Freeze a versioned dataset manifest before strategy discovery and backtesting.

## Research safeguards

- Do not backtest unvalidated chunks.
- Keep development, validation, and final holdout periods chronologically separated.
- Do not tune on the final holdout.
- Account for bid/ask execution, spread, slippage assumptions, commissions where applicable, and intrabar stop/target ambiguity.
- Do not claim complete 2004–2026 coverage unless the manifest proves it.

## Current workflow constraint

The existing workflow .github/workflows/fq-srs-data-download.yml limits each run to 1–31 days and offers M1 or M5. Bulk collection for 2004–2026 therefore requires many bounded runs or a controlled batch workflow. GitHub Actions runtime, artifact retention, and storage limits must be considered; raw data should not be committed to Git history.
