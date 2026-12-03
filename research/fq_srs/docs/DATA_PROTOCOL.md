# FQ-SRS Data Protocol

## Source and provenance

Candidate public source: Dukascopy historical price data. Provider documentation describes historical bars and downloadable data formats; access method and coverage can vary. No coverage period is assumed until actual files are downloaded and audited. See the [Dukascopy historical data guide](https://wiki.dukascopy.com/en/development/data-export/) and [dukascopy-node downloader documentation](https://www.dukascopy-node.app/download-free-forex-tick-data).

## Accepted initial CSV contract

One CSV per side (bid and ask), columns:
`timestamp,open,high,low,close`

- `timestamp`: Unix epoch **milliseconds**.
- All timestamps normalized to UTC.
- OHLC values must be numeric, finite, and logically consistent.
- Duplicate or unsorted timestamps are rejected.
- Bid and ask are inner-joined on exact timestamp; unmatched rows are counted and excluded from the aligned research frame.
- Negative close spread is rejected for manual source-label review.
- SHA-256 is calculated for both original files.

## M1 and M5

M1 is the base series. M5 is aggregated from five aligned M1 bars, requiring exactly five rows in each five-minute bucket. Missing/incomplete buckets are excluded and should be reported separately in later coverage diagnostics.

## Execution model limitations

OHLC data does not reveal the order of intrabar price movements. The baseline backtest therefore assumes stop-loss first when stop and target are both touched in one bar. It uses ask for long entry, bid for long exit, bid for short entry, and ask for short exit. Slippage and commission are explicit configurable inputs. This is still not tick-level execution validation.

## Data rights and compute

Do not commit large market data files to GitHub. Store data outside the repository (private storage or user-provided runtime) and retain manifests, hashes, logs, and small reproducible test fixtures. Respect provider terms and rate limits. GitHub-hosted runners have finite runtime and storage; they are not an unlimited historical-data warehouse.
