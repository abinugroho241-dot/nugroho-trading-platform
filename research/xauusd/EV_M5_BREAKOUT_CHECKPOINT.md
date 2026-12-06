# XAUUSD M5 research checkpoint — exploratory breakout screen

Date: 2026-12-06. Repository checkpoint at start: `d580efc9847982cbf0a0484b51668f86a7b47025`; branch `feature/universal-trading-lab-v0-2`.

## Decision

**No candidate qualifies.** This is a bounded, exploratory family screen, not completion of the requested research program or a broker-ready backtest. The best PF among 16 configurations was 0.514; best WR was 26.3%; best expectancy was -0.416 R/trade. Every tested configuration had negative expectancy and annualized daily HAC Sharpe, PF below 1.30, win rate below 60%, drawdown reaching 100% under the theoretical 1%-fractional sizing, and frequency far above 15–20 trades/month.

| Diagnostic | Highest-PF row | Highest-WR row |
|---|---:|---:|
| Configuration | `LB24_EMA1_SL1.5_RR2.0` | `LB24_EMA1_SL1.5_RR1.5` |
| Trades | 50,349 | 52,145 |
| Win rate | 24.15% | 26.32% |
| Profit factor | 0.514 | 0.514 |
| Expectancy | -0.416 R | -0.416 R |
| Trades/month | 209.8 | 217.3 |
| Max drawdown | -100.0% | -100.0% |
| Net return at theoretical 1% sizing | -100.00 USD | -100.00 USD |

Net terminal equity is effectively zero; numeric floating-point underflow means the exported value is not a meaningful precise residual. These results reject this setup as tested; they do not establish that XAUUSD is untradable or rule out other candidate families.

## Data and method

- Source: EV Trading Labs XAUUSD M5 files, derived from Dukascopy tick feed and provided with bid/ask OHLC. The provider says the data are CC BY 4.0; attribution is required: https://evtradelabs.com/data and https://evtradelabs.com/research.
- Coverage: 2006–2025, 1,440,006 M5 bars, first timestamp `2006-01-01T22:00:00Z`, last `2025-12-31T21:55:00Z`. All 20 annual files validated; zero duplicate timestamps; positive observed spreads throughout; median open spread $0.36, 90th percentile $0.55. Gap counts include market closures; a calendar completeness audit has not been performed.
- Strategy family: previous-channel breakout (12 or 24 bars), optional EMA20/EMA50 direction filter, ATR14 stop (1 or 1.5), target R:R 1.5 or 2, 12-bar time exit; long and short. This is a fixed 16-cell grid. Signal is evaluated on a closed bar, entry at next bar open. No simultaneous positions; one open position at a time.
- Fill logic: long enters at ask/open and exits against bid; short enters at bid/open and exits against ask. Additive slippage assumption USD 0.05 each side. If stop and target are touched within the same bar, stop is assumed first; gap-through stops use the next executable open. The data are M5 OHLC, not tick-by-tick paths.
- Sizing: theoretical 1% of current equity per stop distance. Fractional units are used only as a research calculation; lot minimum/step, contract size, tick value, margin/leverage and USD100 feasibility are not available and therefore not modeled.
- **Costs omitted:** commission and financing/swap, because no target broker/account schedule was specified. Slippage is an explicit assumed stress, not an observed broker quote. Thus net P&L is incomplete and likely too favorable versus a fully costed implementation.
- Validation status: full 2006–2025 window was used in the screening; it is not IS/OOS and contains no untouched holdout. No walk-forward, 1,000-path Monte Carlo, regime/ablation test, or multiple-testing-adjusted final inference was performed for this exploratory family. No candidate finalised; per prompt, there is no final-candidate Monte Carlo to report. Sharpe/P&L values are descriptive diagnostics only.

## Research completion status

- Historical M5 data acquisition/initial integrity checks: completed for these files.
- One bounded 16-config breakout family screen: completed; all rows fail the requested gates.
- Other registry families, full execution contract model, IS/OOS and walk-forward, Monte Carlo, serial-dependence/multiple-testing audit for this new sample, full 30-chart dashboard and all requested table suites: **not complete**.
- Candidate status: `NOT QUALIFIED` for this tested family. Account feasibility and final holdout status: `INSUFFICIENT DATA`.
- No live trading was performed.

## Reproducibility files

This directory includes the Python screen, ranking, transaction CSV, daily/weekly/monthly/yearly exports, annual/monthly summaries, figures, source quality report and SHA-256 for each downloaded annual compressed file. The script expects the 20 provider files at `/tmp/ev-xau-m5/YYYY.json.gz`; source data are not republished in this checkpoint.


## Second family screen: RSI mean-reversion crossover

A separate fixed 8-cell screen used RSI14 threshold crossings (20/80 or 30/70), ATR14 stop 1.5/2.5, RR 1.5/2, both directions, same next-bar bid/ask fill, USD 0.05/side slippage and 12-bar maximum hold. All 8 rows had negative expectancy, PF below 0.50, and maximum drawdown near 100% under theoretical sizing. The best-PF row was `RSI14_cross20_ATR2.5_RR2.0`: 4,950 trades, WR 40.67%, PF 0.491, expectancy -0.175 R, 20.63 trades/month. It nearly matches the requested frequency, but fails profitability, WR, PF, Sharpe, DD and full-cost/account-feasibility requirements. No candidate qualifies.

This mean-reversion family is also exploratory. The full 2006–2025 window was screened; these results are not OOS and do not create an untouched holdout. No final-candidate Monte Carlo or walk-forward was run because none of the 24 exploratory cells qualified.
