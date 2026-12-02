# NTP 5.2 — Warm-up validation (2026-12-02)
Executed on Vercel Sandbox, Node 22, exact frozen engine blob 861a7a110ef096be917d941815f7ea3c52117225. Source: https://github.com/sepaulresearch/market-datasets (CC BY 4.0), SHA-256 archive ef24df726a5bf132f2e481bbb2b68a0a2fc446399a4129607ada50f1252dc2c8; 2,032,041 strictly increasing valid M1 bars, 2021-01-03T23:05Z to 2026-10-01T14:56Z.
Biquote XAUUSD API probes: 500 limit 300 closed M1; 15000 limit 300; previous 24h 300; previous day 0; previous week 0; epoch query HTTP 400; H1 168; M15 192. Do not mix data providers.
Experiment: all runs begin flat at same evaluation start, with same frozen model and parameters (0.01 standard lot, $1000 capital, $0.32/oz spread assumption). Compare exact entry timestamp, direction, entry/SL/TP prices, exits and P/L. These are independent evaluation windows within a single archive, not independent external validation. First test 40 evenly spaced windows x 5000 bars, 30000 bar reference; second test 80 offset windows x 8000 bars, 45000 reference. Windows can overlap between tests.
| Warm-up | Exact windows test 1 | Matching entries test 1 | Exact windows test 2 | Matching entries test 2 |
|---|---:|---:|---:|---:|
| 300 | 3/40 | 86/176 | not run | not run |
| 3000 | 27/40 | 164/176 | not run | not run |
| 6000 | 37/40 | 172/176 | not run | not run |
| 7500 | not run | not run | 78/80 | 563/564 (2 extra) |
| 9000 | 40/40 | 176/176 | 80/80 | 564/564 |
| 12000 | 40/40 | 176/176 | 80/80 | 564/564 |
| 15000 | 40/40 | 176/176 | 80/80 | 564/564 |
9000: exact 167/167 + 548/548 exits; identical simulated P/L to respective reference, no extra or missing entries. P/L reference 0.139 and 152.595 USD respectively. Not evidence of future profitability or Biquote-specific equivalence. Lower warmup guard from 15000/250 H1 to 9000/150 elapsed H1 buckets (40% reduction). Do not alter engine or model. No live eligibility until same-provider data meets guard, freshness, and integrity checks. Existing browser-only collection limitations, gap blocks, and absent automatic email remain. New preview origins may have separate local state. 9000 remains substantially above 300; provider limitation not resolved. Do not claim live validated.
