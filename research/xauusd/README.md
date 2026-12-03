# XAUUSD scientific screening — checkpoint 01 (2026-12-03)

This is an independent historical screening, **not** a replication of an original paper or a live recommendation. No production changes, broker connection or real orders.

## Evidence

- Batten et al. (2018), peer-reviewed, 5-minute spot gold, 2008–2014: [DOI](https://doi.org/10.1016/j.intfin.2017.06.005). Traditional moving-average rules have no predictive power; some longer parameter combinations show predictability. The exact tested rule is not asserted here.
- *Performance of intraday technical trading in China's gold market* (2022), 5-minute Shanghai gold futures: [DOI](https://doi.org/10.1016/j.intfin.2021.101481). Cost/snooping-adjusted evidence is negative.
- *Opening Range Breakout Does Not Survive Trading Costs*, 2026 preprint: [SSRN](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7428398). Not verified as peer-reviewed.
- Bhatti (2026), VWAP/EMA regime framework: [SSRN](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=6650958). Tick-count proxy is not true exchange volume. Deferred pending full methods and volume validity.
- Ike Lim (2026), prior-day liquidity sweep, [independent case study](https://ikelim.dev/projects/xauusd-backtest). Reported M15 win rate 71.17% excludes costs; not peer reviewed. Our M5 implementation uses a different exit and is not a replication.

## Data provenance

The four public `parshant65-lang/Gold-XAUUSD-1m-*-Historical-Data` repositories were cloned. Pinned commits:

| Archive | Commit |
|---|---|
| 2004–2009 | `32b5ac79774680797215267ac807d3884b05deb8` |
| 2010–2014 | `627b3b5adef8d8aa70d876c046b7bcc03ea60841` |
| 2015–2019 | `654002e81dc1ada541d1f20d4964d831d08843ee` |
| 2020–2025 (includes 2026) | `b2cfdc571ffac9eff9f2132ea6946da559d29af2` |

7,109,742 valid M1 rows from 2004-06-11 07:18 UTC through 2026-11-11 13:11 UTC. 5,861 files, no duplicate timestamps or invalid OHLC, all nonzero reported tick volume. 214,392 timestamp discontinuities greater than a minute, including normal closures and potential missing data; not equivalent to missing-candle count. Early years are sparse. No historical spread or real exchange volume. Cross-source reconciliation and timestamp field verification remain pending. All 270 covered calendar months appear in coverage.csv; the outer two months are partial. Positive month ratio includes all covered months, not yet a certified coverage-qualified denominator.

## Rules and reproducibility

`python baseline.py --data /path/archive1 /path/archive2 /path/archive3 /path/archive4 --out results`

`python report.py`

Python with pandas, numpy and matplotlib. M5 bars require five M1 records; no forward fill. New York time (DST via timezone database). Session 08:20–16:00, require complete first 30 minutes and last bar plus minimum 80 of 92 session M5 bars. Trade first valid signal from 08:50 onward, enter next contiguous M5 bar's open, exit 16:00 on final bar close, at most one trade per strategy per day. ORB30 trades close outside the first 30-minute range; EMA50/200 trades the moving-average crossover; prior day sweep trades a price penetration of prior available NY-calendar-day high/low then M5 close back inside. These are independently specified screening rules; no SL/TP, no compounding, no parameter optimization. A prior calendar day can be a partial weekend session.

Fixed 0.10 lot (10 oz); starting reference balance USD 10,000. HFM [public specification](https://www.hfm.com/int/en/trading-instruments/single-product?symbol=XAUUSD) quotes 100 oz/lot and spread *as low as* USD 0.32/oz on Premium. Model adds hypothetical USD 0.10/oz round-trip slippage, no extra commission assumed, no overnight positions. No-cost and 1.5x/2x costs also tested. This is not historical broker bid/ask or an executable fill simulation. The continuous uncapped fixed-lot equity can become negative; it is a diagnostic cumulative profit curve, not a feasible margin-account balance. All three fail even zero-cost; their >100% drawdowns are theoretical, with insolvency before the end of the series.

All three baseline versions: **REJECTED** as currently specified. Not a rejection of entire strategy family. No Pine production deployment, paper-ready status, or trading signal claimed. Three blocked chronological slices (2004–14, 2015–20, 2021–26) are all net negative for every version; these are retrospective diagnostics, not untouched OOS. Next phase: qualify data coverage, acquire full paper methodology, verify actual spread assumptions, and test pre-specified SL/TP/risk models on development then chronological validation data, with new untouched data after rule lock.

## Outputs

`results/audit.json`, `coverage.csv`, `ledger.csv`, `metrics.csv`, `monthly.csv`, and PNG charts. Monthly metrics are provisional because coverage standard has not yet been certified.
