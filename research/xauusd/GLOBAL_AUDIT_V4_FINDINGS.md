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

The artifact's own `audit_gate.json` sets `audit_complete=false` and lists: exact Stage 1 reproduction not established; broker bid/ask and margin unverified; independent holdout unverified; legacy overlapping Monte Carlo prefilters not suitable for certification; intratrade drawdown absent; walk-forward and parameter stability uncertified.

Further scope limitations: the historical series comes from pinned public GitHub archives rather than an independently verified broker feed; fixed price-cost scenarios do not establish actual historical bid/ask, commissions, swaps or financing; the $100 account and broker contract/lot/margin constraints are not validated. The Stage 1 runner is replayed in CI, but V4 does not yet assert row-by-row equality against the V4 reconstructed implementation.

## Reproducibility correction

The prior V4 workflow could check out a fixed old source SHA (`9de7b61…`) while the run reported a later branch SHA. The workflow was corrected to check out the triggering commit and the successful run `47613662781` confirms the event and checked-out SHA match. **The provenance mismatch is resolved.** The Stage 1 source is replayed, but the V4 artifact still lacks an asserted row-by-row reconciliation of the six Stage 1 trade ledgers against the V4 reconstruction; that separate reproducibility blocker remains.

## Next research gate

Do not optimize a candidate or describe the strategy search as complete until the V4 replay is tied to the intended source, Stage 1 comparison is executable and reconciled, execution assumptions/data integrity are validated, and independent chronological walk-forward plus intratrade drawdown and parameter-stability evidence are generated. Then continue candidate families under the unchanged gates. No live trading.
