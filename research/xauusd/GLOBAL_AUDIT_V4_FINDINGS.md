# XAUUSD Global Audit V4 — verified findings

**Status: audit incomplete; no qualified strategy.** This note records what the V4 CI artifact actually establishes. It is not a claim that all XAUUSD methods or the full 20-year research plan have been completed.

## Evidence

- Audit workflow run `47607226962`, commit `f4fbf52cd07fb054f1b6d16b3e1f0fbe54463c27`, completed successfully on 2026-12-06.
- Artifact `xauusd-global-audit-v4`, artifact ID `15970356522`, SHA-256 `2c1d8aff6068b905ece4e51b5765d12c35ace34fe4c445b14a3357417de8ca07`.
- The artifact contains 19,884 parameter/configuration rows across stages 1–9. The standard-cost family has 2,188 unique active return paths after duplicate-path filtering.
- V4's configured qualification screen passed **0** candidates. Its family-wise synchronized block-bootstrap p-values were **1.0** for block lengths 10, 20 and 60; the separate standard-cost studentized bootstrap also returned p=1.0 for all three block lengths. There is no statistically supported winner in this screen.
- Among non-diagnostic standard-cost rows, the largest net result in the artifact is only USD 7.42 across 41 trades (0.49 trades/month, PF 1.19, win rate 43.9%, HAC annualized Sharpe 0.21). This is exploratory and fails the stated frequency, win-rate, PF, Sharpe and trade-count gates.

## What V4 tested

The audited script evaluates M1, M5 and M15 signals with selected causal proxies for daily-level liquidity sweeps, BOS/CHoCH, FVG, EMA trend, sessions, opening-range breakout, mean reversion, VWAP, momentum, structure, RSI, Bollinger/Keltner re-entry, Donchian breakout, volatility, autocorrelation, seasonal and conditional-return hypotheses. It varies direction, stop distance, target multiple, cost assumptions and a limited set of filters.

The candidate return series used for the global statistical screen covers 2016-01-01 through 2022-12-31. This is a seven-year OOS slice, not a 20-year out-of-sample test. The tested labels are implementation proxies; discretionary SMC/ICT, supply/demand and order-block definitions are not certified by these runs. VT01–VT10 are not all present as separately audited candidates in this result.

V4 uses HAC estimates with lag sensitivity (5/20/60) and synchronized circular block resampling to address serial dependence and multiple comparisons. The reported DSR is explicitly an HAC delta-method approximation. The p=1.0 family-wise results do not support an edge. Passing a Python CI workflow is not the same as passing a strategy gate.

## Open blockers

The artifact's own `audit_gate.json` sets `audit_complete=false` and lists: exact Stage 1 reproduction not established; broker bid/ask and margin unverified; independent holdout unverified; legacy overlapping Monte Carlo prefilters not suitable for certification; intratrade drawdown absent; walk-forward and parameter stability uncertified.

Further scope limitations: the historical series comes from pinned public GitHub archives rather than an independently verified broker feed; fixed price-cost scenarios do not establish actual historical bid/ask, commissions, swaps or financing; the $100 account and broker contract/lot/margin constraints are not validated. The Stage 1 runner is replayed in CI, but V4 does not yet assert row-by-row equality against the V4 reconstructed implementation.

## Reproducibility correction

The V4 workflow used to check out a fixed old source SHA (`9de7b61…`) while the run reported a later branch SHA. The workflow has now been changed to use the triggering commit and record the checked-out SHA, script hash, workflow hash, Stage 1 source pin and dataset pins in the artifact. That correction is **pending a fresh successful V4 CI run**; the older artifact remains evidence only for the source it actually executed.

## Next research gate

Do not optimize a candidate or describe the strategy search as complete until the V4 replay is tied to the intended source, Stage 1 comparison is executable and reconciled, execution assumptions/data integrity are validated, and independent chronological walk-forward plus intratrade drawdown and parameter-stability evidence are generated. Then continue candidate families under the unchanged gates. No live trading.
