# Final acceptance — 2026-12-05
Release HOLD. Evidence is scoped to tested commits, not a guarantee of future runs.

| Gate | Status |
|---|---|
| Core research engine | Pass |
| Advanced execution | Pass |
| Optimization | Pass |
| Monte Carlo | Pass |
| Dashboard and reporting | Pass |
| Python tests | Pass |
| Next.js build | Pass |
| API integration | Pass |
| Chromium E2E | Pass |
| Crypto real-market research | Pass |
| FRED 20-year observation endpoints | Pass |
| SPY 20-year OHLC endpoints | Pass |
| Futures integrity | Blocked |
| SPY exploratory real-market backtest | Pass |
| Session completeness | Blocked |
| Data rights | Blocked |
| Security regression | Pass |
| Final bias audit | Blocked |
| Release candidate CI | Pending |
| Release v1.0 | Hold |

SPY: run 47487421467, commit 590a305, 5034 bars, 54 OOS folds, research_complete=true. Artifact 15918004880. Overall workflow failed because ES=F has 18 missing OHLC rows and CL=F has 36 missing rows and two nonpositive OHLC rows. Do not silently delete these or substitute prices. Negative futures prices can be genuine; positive-price return/sizing model is not certified for them.
Security: run 47487328313, commit 2d30d73, API malformed shape and origin checks, browser history, offline viewer injection and null metric regression passed. This is regression evidence, not an independent penetration test.
Python: run 47487425229 passed at 590a305.
Bias: SPY price-only series, dividends and corporate actions not independently verified, approximate UTC daily labels, no certified futures roll methodology. Independent OOS folds reset capital. Do not infer total returns or continuous portfolio results.
Data rights: public accessibility is not permission to redistribute or automate. Yahoo endpoint is experimental; no redistribution rights established. FRED rights vary by series. No certified alternative futures source yet.
Next: independently verify exchange calendars and provider rights, validate contract-specific futures data and price-domain assumptions, finish bias audit and run all release checks on final candidate. No release until 20/20.

## External source review
CME official historical archive: https://www.cmegroup.com/market-data/real-time-and-historical-data.html — paid archive, limited free samples; not a verified free 20-year replacement.
CME schedule API: https://cmegroupclientsite.atlassian.net/wiki/spaces/EPICSANDBOX/pages/457217339 — one year historical schedule, insufficient for the target period.
FinzData: https://finzdata.com/futures-data — free tier last 12 months, insufficient for 20 years. No account created or data purchased.
These are documentation findings, not successful dataset ingestion or legal clearance. Do not mark futures, session completeness or data rights as passed. No automatic deletion of missing sessions, no synthetic replacement of negative prices. Python run 47487527620 passed at 7765fa7; web run 47487425140 passed at 590a305. Release remains HOLD.

## 2026-12-06 strict V1.0 gate audit

See [V1.0_GATE_MATRIX.md](V1.0_GATE_MATRIX.md) for the complete 20-criterion assessment against the latest reviewed branch HEAD, current CI run IDs, the verified V4 provenance, and remaining blockers.

Latest code commits reviewed: `3f45449dfd14d0050287960471c6cefe83f86170` and test commit `9a609546dc9ad1b1bf545c237fc45f81b9ace5e6`. 89/89 local unit tests passed; laboratory CI run `47617304781` and web/API CI run `47617304698` also passed on code-containing commit `666897d14c146499c84c9670ea84ac85f34e1a67`. Corrected XAUUSD V4 run `47613662781` completed successfully and its downloaded artifact digest and checked-out SHA match the recorded provenance. The artifact still reports zero candidates passing and six scientific/execution blockers. The free XAU/USD M1 source candidate from 2005 is not ingested because its documented license terms remain unclear. This is not a release candidate; V1.0 remains **HOLD**.


## 2026-12-06 follow-up — completed-bar alignment and data rights

Code HEAD reviewed: `518ee3040029bf67c9254ac4d2bdc82fa11e4f0b`. The timeframe alignment helper now specifies UTC bar-close timestamps, backward as-of matching, maximum-age filtering, and rejects invalid age values or ambiguous fields. New regression tests cover those inputs and existing future/stale alignment cases. The full local laboratory suite passed 92/92. Laboratory CI [47634438175](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47634438175) and web/API CI [47634438178](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47634438178) succeeded on this code HEAD.

This narrows the alignment helper's input ambiguity but does not certify end-to-end multi-timeframe strategy synchronization; gate 8 remains Partial. No acceptance gate changed status: 10/20 Pass, 9 Partial, 1 Blocked; release remains HOLD.

Official data-rights review: Dukascopy's Terms of Use limit downloads to personal, non-commercial use and prohibit database construction or automated access without express written consent. HistData's official FAQ lists XAU/USD tick/M1 data, identifies M1 OHLC as bid-based, specifies fixed EST without DST, and gives no warranty. The reviewed pages do not establish sufficient permission for automated storage/redistribution. No data was downloaded. The source/license blocker remains open.


## 2026-12-06 follow-up — timeframe integration and execution costs

The latest matrix at code HEAD `cdc923412bb41bbcde00a2fe5e603560d9ad0505` records **11/20 (55%) Pass, 8 Partial, 1 Blocked**. Higher-timeframe confirmation is integrated into walk-forward research with completed UTC bar-close matching, direction agreement, and staleness filtering; local suite 102/102 passed, laboratory CI [47636272265](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47636272265) succeeded, and web/API CI [47636272266](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47636272266) succeeded. Fixed spread scenario modeling and optional configured stop-out improve execution simulation but do not certify floating historical spread, swap/financing, broker-specific maintenance rules, or a real-account replay. Data-rights and 20-year XAUUSD history remain open blockers; release remains **HOLD**.


## 2026-12-06 follow-up — parameter stability and history-source audit

Code HEAD `7bc92abda593389bc2077f08c54d272228da17e7`: local suite 105/105 passed; laboratory CI [47637046798](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47637046798) and web/API CI [47637046742](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47637046742) succeeded. The matrix now reports 11/20 (55%) Pass, 8 Partial, 1 Blocked. Parameter stability is now visible in research output but remains descriptive; no pass threshold or market validation is claimed. Official World Bank monthly gold benchmark data were reviewed but not downloaded because series-level third-party reuse restrictions remain to be verified, and monthly data do not meet the XAUUSD intraday requirement. Release remains **HOLD**.


## 2026-12-06 follow-up — spread trigger and risk sizing verification

At code HEAD `8905270a284bae2d19d89e693a9f32dcf62d50a4`, local laboratory tests passed 110/110. Bid/ask-aware stop and target trigger regressions and per-side cost-aware risk sizing are committed. Laboratory CI [47660115909](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47660115909) and [47660120481](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47660120481), plus Web/API CI [47660115967](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47660115967) and [47660120562](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47660120562), succeeded. Gate status is unchanged at 11/20 Pass, 8 Partial, 1 Blocked. No research artifact was generated by these test workflows; no V1.0 release was made. Data rights, continuous 2006–2025 XAUUSD data, floating costs, financing, and verified broker liquidation terms remain unresolved.


## 2026-12-06 follow-up — configured lot caps

At code HEAD `bcae659bcfb54cc9d4304780a298437ccd7af01b`, the contract sizing simulator applies configured maximum-lot and single-open-position volume-limit caps. Local laboratory tests passed 114/114. Laboratory CI [47661178403](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661178403) and [47661182368](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661182368) succeeded; Web/API PR CI [47661182411](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661182411) succeeded, with push CI running at the time of this note. Full broker costs, maintenance/stop-out terms and historical XAUUSD data rights remain unverified. Acceptance remains 11/20 Pass, 8 Partial, 1 Blocked; no release.


## 2026-12-06 follow-up — archived M5 research artifact audit

The repository contains a committed exploratory reconstruction from EV Trading Labs XAUUSD M5 data covering 2006–2025 (1,440,006 rows). I verified the byte counts and SHA-256 values of all seven listed research outputs against the artifact manifest. The source's annual compressed-file hashes are recorded in `data_quality.json`, but the 20 raw source files are absent, so those hashes and data cannot be independently reproduced from this checkout. The audit reports 18 nonpositive open spreads and 5,440 gaps above five minutes with calendar completeness unassessed. All 24 tested full-sample configurations had negative expectancy and PF below 1; this is exploratory, not holdout validation. EV Trading Labs states free use with attribution, but dataset-specific storage/research rights and the upstream Dukascopy sublicensing basis are not established. No data was downloaded in this session.

At code HEAD `b96dd461c97870db0c3efdcb6a6a3f0296dcb4b2`, local tests passed 114/114. Laboratory CI [47661492336](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661492336) and [47661495638](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661495638), plus Web/API CI [47661492334](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661492334) and [47661495621](https://github.com/abinugroho241-dot/nugroho-trading-platform/actions/runs/47661495621), all succeeded. Gate count remains 11/20 Pass, 8 Partial, 1 Blocked. Release remains HOLD.

## 2026-12-07 NTP archive and model-selection evidence

The [gate matrix](V1.0_GATE_MATRIX.md) records the six-interval Sepaul audit, provenance limits, NHC ESE reference replay, bid-price controls and paired selection-risk diagnostic. Full gate status remains **11/20 (55%) Pass, 8 Partial, 1 Blocked**. The 2006–2025 history still lacks auditable permitted source bytes and historical session rules. Historical ask quotes, account-specific costs and independent production-readiness evidence remain open. Release V1.0 remains HOLD.
