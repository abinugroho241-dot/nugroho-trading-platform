# Public historical data integration — v0.4

## Research-only source: Binance Spot monthly Klines

Provider: Binance Public Data (https://github.com/binance/binance-public-data), via https://data.binance.vision/.
Source files are publicly downloadable ZIP archives; no exchange credentials or trading permission are needed.
This does not certify redistribution rights or exchange quality. Review the provider's data terms before publishing raw records.

The adapter `trading_lab.binance_archive` exposes:
- `monthly_url(symbol, timeframe, year, month)`
- `download_monthly(...)`, which **requires** matching official `.CHECKSUM` SHA-256 metadata
- `parse_monthly_zip(...)`, offline parser
- `ingest_monthly(..., output_dir=..., as_of="2026-12-05T00:00:00Z")`, audited ingestion

It supports nine named requested intervals in the general laboratory, but this *archive adapter* currently supports eight fixed-width intervals: 1m, 3m, 5m, 15m, 30m, 1h, 4h, 1d. Weekly is intentionally blocked until weekly alignment and bar-close availability are certified.

**Important:** Spot archives changed timestamp granularity from milliseconds to microseconds around 2025; the parser detects units, rejects inconsistent timestamps, checks the close time, and converts open time to when the full candle completes. Never use the final candle to enter at its opening price.

Each archived month is validated as a **partial segment**. A 20-year claim requires stitching verified segments, source availability audit, and complete exchange calendar/sessions. Monthly data are **not** a 20-year dataset automatically.

Local runtime network test (2026-12-05): direct DNS request to data.binance.vision failed (`Temporary failure in name resolution`). **No real market data downloaded**. All 25 local unit tests covered code behavior with fixtures; they do not certify actual historical data or performance.

## Next gate
Run integration on network-enabled GitHub Actions, verify archive/checksum, collect provenance (without committing raw downloaded data), then perform a full-range coverage and gap report. Never mark data available based solely on a public URL.

Other markets (forex, equities, metals, indices, futures) remain pending validated licensing, calendar, currency, corporate actions, and provenance rules.
