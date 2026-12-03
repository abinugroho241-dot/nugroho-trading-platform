# SEDE V1.0 — checkpoint 01: statistical discovery

**Status: NOT CERTIFIED — independent audit found a likely +2h winter / +3h summer timestamp offset in the primary M1 archive. Existing UTC time-bin results are invalid pending timezone normalization and full rerun.** This research is educational and does not authorize live trading. No production NTP changes.

Reproduce from four pinned archive clones: `python discover.py --data /path/archive1 /path/archive2 /path/archive3 /path/archive4 --out results` then `python -m unittest -v test_discover.py` and `python report.py`. Python 3, pandas 2.2.3, NumPy, SciPy 1.17.0, matplotlib and reportlab; PDF uses DejaVu fonts. See `research_protocol.md` for the frozen protocol. The second full run corrected the display of unavailable cell means from zero to NaN; no change to eligibility or discovery results. Three unit tests passed.

## Actual results

7,109,742 valid M1 rows, 5,861 files; timestamp mismatches, duplicate timestamps and invalid OHLC all zero. 214,392 discontinuities, with unknown share attributable to normal closures. 267 months passed minimum coverage (125 discovery, 72 validation, 70 recent). This is a minimum screening criterion, not a full exchange-calendar audit; no cross-source or historical bid/ask verification. Tick volume is quote activity.

4,284 hypotheses = 3 signal timeframes * 6 durations * (23 conditions + 96 independent UTC time bins) * 2 directions. They are marginal filters, not arbitrary cross-product feature combinations. Each observation uses next M1 open and contiguous exit at fixed horizon. Observations overlap and are not trade ledger entries. Gross mean and net mean measured in USD per ounce; no assumed account or lot needed.

4,016 hypotheses had >=500 discovery observations across >=60 discovery months. Of these, 2,008 have positive gross mean without costs, 44 above USD 0.10/oz total cost, 3 above USD 0.20/oz and zero above USD 0.32/oz or the modeled USD 0.42/oz. Strongest discovery gross mean USD 0.267441/oz (diagnostic maximum; not a recommended strategy) and corresponding net -0.152559/oz. Validation and recent respective net -0.389764 and -0.280240. No discovery hypothesis passed FDR q<=0.05 or full gate. No shortlisted strategy. All 4,284 results are retained in registry; no post-hoc selection from validation/recent.

## Scope and limitations

Implemented: source audit, candle/momentum/structure/volatility/volume proxies, UTC time analysis, directional fixed-horizon event expectancy, monthly cluster inference and multiplicity correction, frozen candidate selection, cost sensitivity and diagnostic plots. No MFE/MAE, London/NY session labels, ML, joint-condition search, executable trade/account backtest, SL/TP, walk-forward strategy validation, cross-source testing, Monte Carlo or Pine indicator at this checkpoint. These are explicitly gated/deferred, not claimed complete. Equity and drawdown are undefined without a validated strategy and trade ledger. The data has previously been studied, and no pristine holdout is claimed. Gap eligibility and costs are limitations; commission and realized bid/ask/slippage require account-specific evidence.

Next research option: pre-register a distinct 60/120-minute intraday study or conditional volatility-normalized study with separate multiplicity accounting. Do not repeatedly mine the same data to force success. New untouched observations are necessary before paper-ready status.

## Outputs

`results/` contains actual audit, manifest, coverage, complete hypothesis registry, session and market behavior breakdowns, candidate file (header only, as none passed), summary, cost sensitivity, diagnostic chart and PDF checkpoint. No fabricated transaction ledger, equity curve or profit heatmap.
