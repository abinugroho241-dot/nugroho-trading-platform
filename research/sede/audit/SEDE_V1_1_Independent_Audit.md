# SEDE V1.1 — Independent Research Audit (initial findings)

Date: 2026-12-03
Branch: research/sede-v1
Scope: static review of the committed discovery implementation, source provenance review, and a limited independent OHLC/time alignment check. This is an audit checkpoint, not a rerun of all 7.1m observations.

## Executive verdict

**BLOCKED — do not use the existing UTC time-bin results, do not register new time-of-day hypotheses, and do not promote any strategy.**

A cross-source comparison strongly indicates that the primary M1 archive's timestamps are not UTC as labeled. The M1 archive aligns with an independent UTC H1 series when shifted by +2 hours in January 2021 and +3 hours in June 2021. This is consistent with a DST-observing UTC+2/UTC+3 server clock, but the exact source timezone must be confirmed. The existing loader parses naive `datetime_utc` strings with `utc=True`, so it treats the mislabeled local timestamps as UTC. The epoch timestamp agrees with that same string, which explains why the previous timestamp-mismatch audit returned zero.

## 1. Statistical implementation review

### 1.1 Expectancy and p-value estimands are inconsistent

In `discover.py`, monthly net means are computed as `net[z].sum()/nn`, which is observation-weighted across months. The one-sided t-test is instead applied to `v`, the vector of per-month average returns, with each active month weighted equally. Therefore the reported `*_net_mean` and `*_p` do not test the same estimand. This must be corrected and explicitly named before using the p-values for FDR or candidate selection.

### 1.2 Month denominator

The p-value sample includes months with at least one qualifying event (`z = pm & (n > 0)`). The positive-month ratio divides by all qualified months in the period, including months with zero events (which are counted as not positive). This is conservative for the positive-month ratio, but the distinction is not represented clearly in output metadata. Store active-month count, all-qualified-month count, and zero-event-month count separately.

### 1.3 Dependence and multiplicity

The current t-test treats monthly clusters as independent. Clustering within a month does not address serial dependence across adjacent months. The 4,284 hypotheses are also highly dependent because signals and holding windows overlap. BH is implemented in the standard sorted-p adjustment form, but its inferential guarantee depends on assumptions about dependence and valid marginal p-values. Re-evaluate with a predeclared dependence-robust method (e.g. HAC on the monthly series plus a conservative multiplicity sensitivity such as Benjamini–Yekutieli or block-based max-statistic inference). Do not select whichever method gives the most favorable result.

### 1.4 Directional expectancy and costs

The implemented event P&L is `sign * (exit_open - entry_open) - 0.42` USD/oz. The fixed cost is subtracted for both BUY and SELL, which is directionally correct for a round-trip cost assumption. The stress mean subtracts a further 0.42 from the baseline net mean, representing total modeled cost of 0.84 USD/oz; the cost-sensitivity table compares gross mean to each stated total cost. These arithmetic operations are internally consistent.

However, USD 0.42/oz is a scenario assumption, not an empirically verified historical spread/slippage series for the data feed or the user's HFM Premium account. The independent source has a separate raw-spread OTC feed and explicitly requires commissions and slippage to be modeled. It cannot be used as a proxy for HFM fills without evidence.

### 1.5 Coverage gate is too permissive

A weekday is currently qualified with only 300 observed M1 candles. That is 20.8% of a 1,440-minute UTC day; it can classify a severely incomplete day as usable. The monthly rule of ten such days does not establish normal market-session coverage. Replace this with an explicit expected-session calendar and coverage ratio, accounting for broker closures and DST. Do not treat the existing 267 qualified months as fully calendar-certified.

## 2. Source provenance

The four public archive repositories exist and the exact commit IDs recorded in `results/data_manifest.json` resolve to commits in their respective repositories:

| Archive | Repository | Pinned commit |
|---|---|---|
| 2004–2009 | `parshant65-lang/Gold-XAUUSD-1m-2004-2009-Historical-Data` | `32b5ac79774680797215267ac807d3884b05deb8` |
| 2010–2014 | `parshant65-lang/Gold-XAUUSD-1m-2010-2014-Historical-Data` | `627b3b5adef8d8aa70d876c046b7bcc03ea60841` |
| 2015–2019 | `parshant65-lang/Gold-XAUUSD-1m-2015-2019-Historical-Data` | `654002e81dc1ada541d1f20d4964d831d08843ee` |
| 2020–2025 (repository includes data through 2026-11-11) | `parshant65-lang/Gold-XAUUSD-1m-2020-2025-Historical-Data` | `b2cfdc571ffac9eff9f2132ea6946da559d29af2` |

The archive README defines `timestamp` as Unix milliseconds UTC and `datetime_utc` as a UTC string. It identifies `volume` as tick volume/quote activity, not centralized traded volume.

**Provenance limitation:** the research loader records each local clone's HEAD SHA but does not verify its remote URL against the expected repository or assert that HEAD equals the four expected commits. Its aggregate SHA-256 is a concatenation of file bytes in sorted path order without path/length framing; it is not a per-file manifest and is not independently reproducible from the report alone. Add remote/commit assertions and a per-file SHA-256 manifest.

## 3. Independent source comparison — timestamp finding

Independent source: `sepaulresearch/market-datasets`, commit `8a133f5bf704babc4633ed76afb4e9a85aa184ae`. Its README describes a broker-anonymized raw-spread ECN/STP OTC feed, UTC bar-open timestamps, and an XAUUSD H1 series. It lists 33,991 H1 bars from 2021-01-03 23:00 UTC to 2026-10-01 14:00 UTC. It also publishes SHA-256 checksums, including:
- H1 CSV: `50e80d0cc3639cfb2e7170d887d8529d39bfadb15f0c86b7c03441748a29ac1c`
- Multi-timeframe ZIP: `ef24df726a5bf132f2e481bbb2b68a0a2fc446399a4129607ada50f1252dc2c8`

A sample of complete hourly M1 bars from the primary archive was aggregated to OHLC and compared with the independent H1 feed:

| Sample date | M1-to-H1 timestamp shift | Complete hourly matches | Maximum absolute OHLC difference |
|---|---:|---:|---:|
| 2021-01-04 | +2 hours | 21 | 0.243 USD/oz |
| 2021-06-15 | +3 hours | 17 | 0.224 USD/oz |

For the winter sample, no shift, +1h, or +3h did not produce close OHLC agreement; +2h did. For the summer sample, +3h did; +2h did not. The close agreement after the seasonal shift is strong evidence that the primary archive's timestamp labels are offset relative to the independent UTC feed. The test is a limited sample, not a full-period reconciliation, and the feeds are not the same broker. A small number of bars may differ because of feed/aggregation differences.

**Consequence:** the existing `datetime_utc`/epoch consistency check is not sufficient to establish UTC. UTC quarter-hour bins, calendar-day boundaries, and any future London/New York session analysis are currently untrusted. Do not silently apply a fixed +2h correction: the observed seasonal change means a timezone/DST rule or authoritative provider clarification is required. Reconcile additional dates and years, determine the actual source timezone, then regenerate timestamps and all derived results.

## 4. Required remediation gates

1. Obtain authoritative confirmation of the M1 archive's timestamp timezone and DST policy, or establish it by broad cross-source matching over multiple years.
2. Build a reproducible timestamp normalization step that preserves original timestamps and records the applied timezone conversion.
3. Add tests for winter/summer UTC conversion, UTC day/month boundary behavior, and timestamp matching against independent bars.
4. Re-run the full audit and discovery after normalization; all previous UTC time-bin findings are provisional/invalid until then.
5. Replace the 300-candle weekday rule with a session-calendar coverage gate and publish missing-minute diagnostics by date and month.
6. Reconcile the independent H1 series across the full overlapping period, report OHLC error distributions and matched/missing bars, and compare the independent M1 archive where feasible.
7. Correct and document the inferential estimand, use dependence-robust inference, and rerun FDR/multiplicity tests.
8. Only after all gates pass, preregister new hypotheses and run an executable trade-ledger backtest with empirically supported costs.

## 5. Current decision

- Existing discovery result: **not certified** pending timestamp and inference remediation.
- UTC quarter-hour analysis: **invalid pending correction**.
- Historical strategy candidate: **none approved**.
- Executable strategy backtest and TradingView indicator: **blocked**.
- No production changes or live trading have been made.
