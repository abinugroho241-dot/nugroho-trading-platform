# XAUUSD M5 research checkpoint — reproducibility reconstruction

Date: 2026-12-06. Repository branch: `feature/universal-trading-lab-v0-2`.

## Decision

**No qualified strategy.** A reproducibility reconstruction screened 24 fixed configurations on EV Trading Labs XAUUSD M5 data from 2006–2025: 16 previous-channel breakout and 8 RSI mean-reversion configurations. All 24 had negative expectancy, PF below 1, and theoretical-equity drawdown near 100%; none met the requested gates. The entire period was used for exploration, so the figures are descriptive full-sample diagnostics and are not out-of-sample evidence.

This reconstruction does **not** reproduce the exact result tables previously stated in this checkpoint’s earlier revisions. The earlier revisions claimed scripts, ledgers, figures, and source manifests that were not present in the repository at the verified branch head. The headline rows below supersede those unverified figures. They are a transparent replay from the prose rules, not an exact reproduction of the missing historical run.

| Family | Best-PF configuration | Trades | Win rate | PF | Expectancy (R) | Net P&L on theoretical $100 | Max DD | Trades/month | Annualized HAC Sharpe |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Breakout | `LB24_EMA1_SL1.5_RR2.0` | 54,011 | 29.44% | 0.571 | -0.0524 | -$100.00 | 100.0% | 225.08 | -1.70 |
| RSI mean reversion | `RSI14_cross20_1.5_RR1.5` | 5,306 | 36.60% | 0.469 | -0.2285 | -$100.00 | 100.0% | 22.11 | -3.74 |

The best breakout win rate among all 16 cells was 32.46% (`LB12_EMA0_SL1.5_RR1.5`); the best RSI win rate was 40.64% (`RSI14_cross20_2.5_RR1.5`). The strategy registry result is **0 pass / 24 fail** for this screen only. These failures reject the tested configurations, not all possible XAUUSD methods.

## Reconstruction method

- Source: EV Trading Labs XAUUSD M5 historical bid/ask OHLC. Provider page: https://evtradelabs.com/data. The page states free use with attribution to EV Trading Labs; check the provider’s current terms before redistribution. No CC BY license is asserted here.
- Sample: 1,440,006 bars in 20 annual files, 2006–2025. The per-year SHA-256 values and OHLC/spread checks are in `artifacts/ev_m5_screen_reconstruction_2026-12-06/data_quality.json`. Timestamps were strictly increasing with no duplicate timestamps. The source contains **18 zero or negative open-spread rows** (2016:6, 2017:6, 2018:2, 2023:1, 2024:1, 2025:2); prior claims that all observed spreads were positive were incorrect. Gap and calendar-completeness review remains limited; gaps are not automatically classified as feed errors because XAUUSD market closures occur.
- Breakout grid: channel lookback 12 or 24 bars; EMA direction filter off/on; ATR14 stop multiple 1 or 1.5; reward/risk 1.5 or 2. RSI grid: RSI14 crossing thresholds 20/80 or 30/70; ATR14 stop 1.5 or 2.5; reward/risk 1.5 or 2. The position is closed after at most 12 bars. A signal forms on a completed bar and enters at the next bar’s open. One position at a time; long and short are included.
- Execution: long entry at ask and exit at bid; short entry at bid and exit at ask; assumed USD 0.05 slippage per side; no commission or swap; same-bar stop/target ambiguity resolves to stop first; gaps through stops use next executable open. M5 OHLC cannot resolve the true intrabar path.
- Risk sizing: theoretical fractional ounces, set from 1% of current equity divided by planned stop loss including entry spread and assumed round-trip slippage. Broker lot step/minimum, margin/leverage, contract/tick specifications, financing, and USD100 account feasibility are not modeled. Equity compounding to near zero makes closed and intratrade maximum drawdown 100%; terminal dollar residuals are numerically negligible.
- Code: `replay_ev_m5_screens.py`. Command: `python research/xauusd/replay_ev_m5_screens.py --data-dir /path/to/annual-data --output-dir /path/to/output`. Outputs include all 24 configuration metrics, data-quality checks, annual and monthly tables, and the best-PF candidate’s equity/drawdown chart. The local replay also produced a full daily-equity series and a compressed ledger for the best-PF breakout candidate; large row-level exports are not committed in this compact checkpoint.

## Statistical and bias status

- Causality: indicators/signals use closed bars; entry uses the next bar open; stop/target are anchored to that next-bar entry price. This removes the previously identified use of close-anchored stop/target after next-open entry.
- Same-bar ambiguity is resolved conservatively (stop first), but OHLC still cannot determine precise intrabar ordering or executable liquidity.
- HAC Sharpe accounts for serial dependence in daily marked-to-market equity returns, but it is descriptive. It does not correct for the strategy grid’s multiple comparisons or selection bias.
- Parameter stability has not been established. No untouched holdout, IS/OOS split, walk-forward test, bootstrap/Monte Carlo path study, White Reality Check, or PBO/DSR analysis was run for these reconstructed cells. Do not treat the best cell as selected for deployment.
- Costs remain incomplete: commission and financing/swap are omitted. The fixed slippage is an assumption, not a broker-validated quote. Account feasibility is unknown.

## Research status

- Reproducibility reconstruction of these two exploratory screens: completed locally and summarized in the committed outputs.
- Reproduction of the missing earlier run: **not possible** from the branch artifacts; its stated headline numbers remain unverified.
- Global Audit V4: remains incomplete. Existing V4 report identifies blockers including exact Stage 1 comparison, broker execution/margin specification, independent holdout, legacy Monte Carlo reconciliation, intratrade drawdown, and walk-forward/parameter stability.
- Other requested strategy families, VT01–VT10, full-cost broker modeling, IS/OOS and walk-forward evaluation, Monte Carlo, multiple-testing correction, complete dashboard, and full strategy registry: **not complete**.
- Live trading: none.

## Reproducibility artifacts

- `replay_ev_m5_screens.py`
- `artifacts/ev_m5_screen_reconstruction_2026-12-06/metrics.csv`
- `artifacts/ev_m5_screen_reconstruction_2026-12-06/data_quality.json`
- `artifacts/ev_m5_screen_reconstruction_2026-12-06/top_pf_annual.csv`
- `artifacts/ev_m5_screen_reconstruction_2026-12-06/top_pf_monthly.csv`
- `artifacts/ev_m5_screen_reconstruction_2026-12-06/top_pf_equity_drawdown.png`
- `artifacts/ev_m5_screen_reconstruction_2026-12-06/artifact_manifest.json`

Raw source data are not bundled. The replay expects the 20 annual `YYYY.json.gz` files in the user-supplied data directory.
