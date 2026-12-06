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

See [V1.0_GATE_MATRIX.md](V1.0_GATE_MATRIX.md) for the complete 20-criterion assessment against branch HEAD `f4fbf52cd07fb054f1b6d16b3e1f0fbe54463c27`, current CI run IDs, the V4 source pin limitation, and remaining blockers.

At audited HEAD `80ff89db641137df7f2eec0698ce89604b167573`, the strict score was **8/20 fully verified (40%)**, 10 partial, 2 blocked. A direction-aware short-signal correction is now in progress; it is not counted until its tests and CI pass. This is not a release candidate; V1.0 remains **HOLD**.
