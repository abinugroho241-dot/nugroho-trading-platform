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


## World Bank Pink Sheet gold — monthly benchmark only, not ingested (2026-12-06)

The official [Commodity Markets page](https://www.worldbank.org/en/research/commodity-markets) publishes monthly historical workbook downloads, including `CMO-Historical-Data-Monthly.xlsx`. The [World Bank dataset terms](https://www.worldbank.org/ext/en/legal/terms-conditions/datasets) permit free copying, downloading, and sharing under CC BY 4.0 by default, with a stated exception for third-party data that may carry different restrictions; attribution to the Bank and known data providers is required. The [catalog record](https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections) identifies the public dataset and CC BY 4.0 license.

This is a monthly USD/troy-ounce gold benchmark, not broker XAUUSD OHLC, intraday ticks, bid/ask quotes, or a tradable execution history. The gold series' source notes must be checked against any third-party restrictions before this workbook is ingested or redistributed. The workbook was not downloaded because those series-level terms have not been established in this audit. It cannot replace the 2006–2025 XAUUSD intraday-history requirement.

## EV Trading Labs XAUUSD M1 archive — candidate, not ingested (2026-12-06)

The provider's [data catalogue](https://evtradelabs.com/data) lists XAUUSD M1 files for 2003–2026, states that the files are free to use with attribution, and says M1/current-year files require a free account. Its [XAUUSD statistics page](https://evtradelabs.com/stats/XAUUSD) reports 8,009,074 M1 bars from 2003-05-05 through 2026-12-01 and identifies Dukascopy ticks aggregated by EV Trading Labs as the source. The catalogue describes UTC epoch timestamps at bar open and `.json.gz` files.

The published attribution statement is useful evidence, but the site's general [terms](https://evtradelabs.com/terms) do not state a dataset-specific license, explicit research/storage permission, or sublicensing basis for the underlying Dukascopy ticks; they separately describe product licenses and broad intellectual-property protection. The previously reviewed Dukascopy website terms restrict automated downloads from Dukascopy itself. Those terms do not prove that a third-party distributor lacks rights, but the distributor page does not establish those rights either. No account was created and no file was downloaded. Treat this as an unverified source candidate until a dataset-specific license or written clarification establishes research storage and use rights. Do not redistribute raw data.

The repository already contains a pre-existing M5 reconstruction that reports use of 20 annual files from this provider; its seven research output files have valid recorded SHA-256 values. The raw annual source files are not bundled, so this does not permit independent source-file checksum verification or establish that their earlier download was rights-cleared. This audit did not download additional files. See `research/xauusd/EV_M5_BREAKOUT_CHECKPOINT.md` and its artifact manifest for the bounded research results and limitations.

## NTP preview XAU/USD M1 archive — Sepaul Research

NTP preview branch `feature/nhc-ese-research` uses [Sepaul Research Empirical Market Datasets](https://github.com/sepaulresearch/market-datasets) for yearly XAU/USD M1 history. The publisher declares [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and describes a broker-anonymized OTC spot gold CFD feed. Credit Mikael Bradford S. R. Sepaul and Sepaul Research, retain the source and license links, and identify the normalization when sharing adapted data. The underlying broker is anonymized, so independent verification of the feed's contractual provenance is unavailable.

From `laboratory/`, run `python -m trading_lab.sepaul_archive 2025 results/sepaul-2025`. It downloads the ZIP from a pinned publisher commit, checks the published SHA-256 and validates the selected year using the existing laboratory OHLCV loader. An optional `--archive /path/to/archive.zip` uses the same digest check. Select a year from 2021 through 2025, matching NTP's annual archive selector. The upstream ZIP also contains a partial 2026 series. It does not cover 2006–2020.

Use the generated `bars.csv` as `data_path` in the laboratory research configuration and copy the manifest's `data` mapping to the configuration's `data` field. The importer converts UTC open times to completed-candle timestamps, keeps bid OHLC and tick volume, and writes separate provenance and quality evidence. Brief and long intervals are reported without classifying them as feed outages or market closures. The source does not supply ask OHLC or broker-specific execution costs. Leave the simulator's midpoint-spread adjustment at zero for these bid bars. Treat results as indicative and use verified quote and cost data for broker-realism studies.
