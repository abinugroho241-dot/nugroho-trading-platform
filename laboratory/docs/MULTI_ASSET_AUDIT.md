# Multi-asset research audit

Verified GitHub Actions run: 47484565749, commit f7df960cb8b0654eac7a0fc5581a83fa16c8a589.
BTCUSDT and ETHUSDT each returned 1,094 daily bars for 2021-01-02 through 2023-12-31 UTC.
Three baseline strategies per asset completed eight independent OOS folds each (48 total).
500 bootstrap simulations were run per strategy.

Dataset SHA256:
- BTCUSDT: ed57f290c52e1df83592f8a3fb87d18e71fde4ce5a3203df5fac987f397ef7a1
- ETHUSDT: 1c46146de0b5a16f1574b9a4cdfdd57a69941ad9e8d986a778ce0346756a89f6

Important findings:
- Results vary materially by fold; several momentum and SMA folds are negative.
- Bootstrap outputs are empirical resampling diagnostics, not forecasts.
- Prior implementation concatenated returns from independent, flat-start OOS folds before bootstrap. This crosses reset boundaries and is methodologically invalid.
- Corrected baseline and advanced reporting to calculate bootstrap and tail-risk diagnostics independently per fold. Added regression test asserting each five-bar fold has horizon five, not a concatenated horizon.
- New regression test and revised implementation commits require CI verification before acceptance.
- This is a 3-year, two-asset smoke test, not 20-year coverage, comprehensive multi-market validation, or evidence of a profitable strategy.
