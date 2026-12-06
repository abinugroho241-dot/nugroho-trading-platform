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

## XAU/USD M1 candidate — not approved or ingested (2026-12-06)

HistData's official pages list XAU/USD, offer M1 and tick files organized by pair/year/month, and the download portal shows an XAU/USD entry for August 2005. This is a candidate for a 20-year coverage probe, not proof of a continuous 20-year series. The provider's FAQ says M1 bars are based on bid ticks, bid/ask is present only in Generic ASCII tick files, timestamps use EST without daylight-saving adjustment, and the provider gives no warranty or certification.

The official FAQ/download pages reviewed do not state an explicit data-use or redistribution license. Public access and a free download are not treated as permission. No files were downloaded or used. Do not mark data rights, actual history coverage, or historical-spread execution as passed until terms are clarified and the downloaded files are audited.

Official pages reviewed: [HistData FAQ](https://www.histdata.com/f-a-q/), [download portal](https://www.histdata.com/download-free-forex-data/), [data specification](https://www.histdata.com/f-a-q/data-files-detailed-specification/).

## Dukascopy historical data — not approved for autonomous ingestion

Dukascopy's published website terms require prior express written consent for automated access/acquisition by bots or data-mining tools; downloads are licensed for personal, non-commercial use. Its separate S3 historical-data guide uses a Requester Pays bucket, so transfer charges may apply. This source is not used by the autonomous pipeline under the current no-permission/no-cost constraints. See [Dukascopy terms](https://www.dukascopy.com/swiss/sk/legal-pages/terms-of-use/) and the [historical data export guide](https://wiki.dukascopy.com/en/development/data-export/).
