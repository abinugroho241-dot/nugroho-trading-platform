# XAUUSD Global Audit V4 — verified findings

**Status: audit incomplete; no qualified strategy.** This note records what the V4 CI artifact actually establishes. It is not a claim that all XAUUSD methods or the full 20-year research plan have been completed.

## Evidence

- Corrected audit workflow run `47613662781`, event and checked-out commit `1c7f53df15b41c2b7fe46be545593b199f1d5867`, completed successfully on 2026-12-06. Laboratory and web workflows for that commit also passed: `47613666576` and `47613666549`.
- Artifact `xauusd-global-audit-v4`, artifact ID `15973452478`, SHA-256 `db371953aa5402bc935e26dd1242f54e848f1df745b54b39cb07e2cb8e013e51`. The SHA was computed on the downloaded ZIP. `provenance.txt` records identical `event_sha` and `checked_out_sha`, plus audit-script, workflow, Stage 1 source, and four archive pins.
- The artifact contains 19,884 parameter/configuration rows across stages 1–9. The standard-cost family has 2,188 unique active return paths after duplicate-path filtering.
- V4's configured qualification screen passed **0** candidates. Its family-wise synchronized block-bootstrap p-values were **1.0** for block lengths 10, 20 and 60; the separate standard-cost studentized bootstrap also returned p=1.0 for all three block lengths. There is no statistically supported winner in this screen.
- Among non-diagnostic standard-cost rows, the largest net result is USD 7.42 across 41 trades (0.49 trades/month, PF 1.19, win rate 43.9%, closed-trade drawdown 7.04%, HAC annualized Sharpe 0.21). It fails the trade-count, frequency, win-rate, PF, Sharpe and net-profit threshold gates.

## What V4 tested

The audited script evaluates M1, M5 and M15 signals with selected causal proxies for daily-level liquidity sweeps, BOS/CHoCH, FVG, EMA trend, sessions, opening-range breakout, mean reversion, VWAP, momentum, structure, RSI, Bollinger/Keltner re-entry, Donchian breakout, volatility, autocorrelation, seasonal and conditional-return hypotheses. It varies direction, stop distance, target multiple, cost assumptions and a limited set of filters.

The candidate return series used for the global statistical screen covers 2016-01-01 through 2022-12-31. This is a seven-year OOS slice, not a 20-year out-of-sample test. The tested labels are implementation proxies; discretionary SMC/ICT, supply/demand and order-block definitions are not certified by these runs. VT01–VT10 are not all present as separately audited candidates in this result.

V4 uses HAC estimates with lag sensitivity (5/20/60) and synchronized circular block resampling to address serial dependence and multiple comparisons. The reported DSR is explicitly an HAC delta-method approximation. The p=1.0 family-wise results do not support an edge. Passing a Python CI workflow is not the same as passing a strategy gate.

## Open blockers

The artifact's own `audit_gate.json` sets `audit_complete=false`. Exact Stage 1 reference reproduction now passes a local hash replay check, and a V4 workflow assertion is pending; **Stage 1 versus V4 reconstructed rows are still unreconciled**. Other blockers remain: broker bid/ask and margin unverified; independent holdout unverified; legacy overlapping Monte Carlo prefilters not suitable for certification; intratrade drawdown absent; walk-forward and parameter stability uncertified.

Further scope limitations: the historical series comes from pinned public GitHub archives rather than an independently verified broker feed; fixed price-cost scenarios do not establish actual historical bid/ask, commissions, swaps or financing; the $100 account and broker contract/lot/margin constraints are not validated. The Stage 1 runner is replayed in CI, but V4 does not yet assert row-by-row equality against the V4 reconstructed implementation.

## Reproducibility correction and Stage 1 scope finding

The prior V4 workflow could check out a fixed old source SHA (`9de7b61…`) while the run reported a later branch SHA. The workflow was corrected to check out the triggering commit and successful run `47613662781` confirms the event and checked-out SHA match. **The provenance mismatch is resolved.**

The exact pinned Stage 1 source (`0807e1e…`, Git blob `6eca820…`) and its six original-direction trade ledgers are now protected by an executable verifier. The artifact ZIP digest was independently rechecked as `db371953…`; local verification confirmed all six expected row counts and ledger SHA-256 values. The V4 workflow now reruns the pinned source and runs this verifier on its fresh `/tmp/sweep` outputs, writing a JSON report into the uploaded artifact. That CI rerun is pending. This will certify deterministic reproduction of the Stage 1 reference output; it does **not** certify row-by-row equality between Stage 1 and the V4 reconstruction, which remains open.

The replay also exposes a material coverage error in the Stage 1 interpretation: all six original-direction ledgers stop by 2007, with no trades from 2008–2025. In the pinned source, `oz=int(equity*.01/.92)` and `if oz<1: break` terminate trading once equity falls below about USD92. Starting equity is USD250, not the requested USD100. Although the source data span 2006–2025, the trade evidence spans only 14–22 active months. The exported `monthly_entries` values divide by 240 months and show 1.13–1.26 trades/month; the correct active-month rates are 12.32–19.43. Those metrics must not be described as a 20-year strategy validation or as the requested USD100 test. The exact hashes, active dates, frequency recalculation, and terminal equity are in `artifacts/GLOBAL_AUDIT_V4_STAGE1_REPLAY_2026-12-06.json`.

## Next research gate

Do not optimize a candidate or describe the strategy search as complete until the Stage 1 replay CI assertion passes, Stage 1 and V4 rows have a defined common-sample reconciliation, execution assumptions/data integrity are validated, and independent chronological walk-forward plus intratrade drawdown and parameter-stability evidence are generated. Correct the Stage 1 stopping rule and USD100 sizing before using its full-period rate or return claims. Then continue candidate families under the unchanged gates. No live trading.
