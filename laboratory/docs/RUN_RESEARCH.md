# Run research locally

From the laboratory directory, install dependencies with `python -m pip install .`.
Run `python -m trading_lab.cli experiment.json results/run-001`.
The output directory must not already exist.

Example experiment.json (replace data path and metadata with verified source information):

```json
{"data_path":"bars.csv","data":{"as_of":"2024-03-31T23:59:59Z","symbol":"BTCUSDT","market":"crypto","source":"verified local archive","timeframe":"1d"},"experiments":{"momentum":{"lookback":[2,5,10]},"buy_and_hold":{}},"research":{"train_size":30,"test_size":15,"simulations":1000}}
```

CSV requires timestamp (explicit timezone, completed bar), open, high, low, close; volume is optional. Baseline output: report.json, report.html (open locally), equity.csv.

Baseline reports now include an OOS ranking by mean independent-fold net profit. If `buy_and_hold` is included in `experiments`, the report also contains fold-paired deltas against that baseline. The ranking is descriptive OOS evidence, not a strategy selection guarantee.

For a controlled ablation, call the Python API and provide a baseline target generator plus one or more variants. All variants are evaluated on the same chronological folds; each generator receives only the data through that fold's OOS end:

```python
import pandas as pd
from trading_lab.pipeline import research

def momentum_targets(bars):
    return (bars.close > bars.close.shift(20)).astype(int)

def trend_filtered_momentum(bars):
    trend = bars.close > bars.close.rolling(50, min_periods=50).mean()
    return ((bars.close > bars.close.shift(20)) & trend).astype(int)

report = research(
    bars,
    {"momentum": {"lookback": [20]}, "buy_and_hold": {}},
    train_size=500,
    test_size=100,
    ablation_baseline="momentum_without_filter",
    ablation_variants={
        "momentum_without_filter": momentum_targets,
        "momentum_with_trend_filter": trend_filtered_momentum,
    },
)
```

The `ablation` result reports paired fold metrics and deltas. Review each target generator for causal feature construction before interpreting results. Ablation folds also reset capital and do not represent one continuous portfolio.

For advanced mode set "mode":"advanced" and replace research with {"strategy":"momentum","grid":{"lookback":[2,5]},"train_size":30,"test_size":15,"direction":"long"}. Advanced output: report.json, summary.json, report.html and equity.csv. Bootstrap and tail risk are omitted when equity becomes nonpositive or returns are invalid.

The Python execution API can optionally apply explicit contract lot sizing and an initial-margin cap. Pass a `contract` mapping in `execution_kwargs`, for example `{"contract_size":100,"min_lot":0.01,"lot_step":0.01,"leverage":100}`. These values are hypothetical until confirmed for the selected broker and historical period; the simulator does not model maintenance-margin liquidation, financing, or changing broker specifications. A sizing result is not evidence that a real account is feasible.

Both research execution paths accept `spread_bps` as a fixed full quoted-width scenario. It is applied adversely on entry and exit, and to open-position liquidation marks. When set above zero, input OHLC must represent midpoint prices. Do not use this adjustment with bid-only bars or quote bars whose ask side is already represented; that would double-count or misstate spread. This scalar does not reproduce a floating historical spread series. For HFM or another broker, use verified, time-aligned bid/ask data and server-specific contract terms before making broker-realism claims. For example, an advanced research config may set `research.spread_bps` for a stress scenario; zero is the default when no defensible spread assumption is available.

`advanced_research` also accepts completed higher-timeframe bars and a confirmation strategy through `confirmation_bars`, `confirmation_strategy`, optional `confirmation_params`, optional `confirmation_direction`, and `confirmation_max_age_minutes`. Timestamps must already be normalized to UTC bar closes. At each lower-timeframe close, only the latest higher-timeframe signal with a close at or before that time can confirm it; opposite, flat, missing, or stale confirmations produce a flat target. The feature is causal by construction, but provider timestamp normalization and strategy-specific market validation remain the caller's responsibility. Synthetic regression coverage is not evidence of a profitable or complete XAUUSD study.

Walk-forward outputs also include a descriptive `parameter_stability` summary: selected values by fold, dominant share, and normalized entropy. It reports selection variation only; it applies no pass threshold and is not a substitute for a pre-registered stability criterion, independent holdout, or multiple-testing/overfitting correction.

Independent folds reset capital; do not interpret them as a continuous portfolio. Coverage endpoints do not establish continuity. No broker orders, no forecast guarantees. Advanced short simulation excludes margin, borrow and funding. Historical source verification and browser testing remain separate acceptance tasks.

### Selection-risk diagnostic for baseline research

Set `research.selection_audit_options` to a mapping such as `{"block_size":3,"simulations":1999,"seed":42}` and include `buy_and_hold` among the experiments. The diagnostic compares paired net-profit deltas on identical chronological OOS folds, centers each strategy's deltas and jointly resamples consecutive folds. The resampled maximum mean provides a family-wide diagnostic and adjusted comparison p-values. The approach follows the maximum-statistic principle in [White's Reality Check](https://doi.org/10.1111/1468-0262.00152) with circular blocks of fold outcomes.

Freeze the candidate family, cost scenarios and block size before evaluation. Missing family members or unmatched fold windows suppress the test. Small fold counts or longer dependence weaken inference. Results apply only to the submitted family and development OOS windows. They do not account for experiments omitted from the family or repeated inspection of the same history.

The [XAUUSD 2025 example config](../../research/xauusd/artifacts/ntp_sepaul_audit/oos_2025_config.json) uses the pinned Sepaul M1 import and a bid-price execution scenario. Its [summary](../../research/xauusd/artifacts/ntp_sepaul_audit/oos_2025_summary.json) records exact folds, selected parameters, test statistics and source hashes. From `laboratory/`, first run `python -m trading_lab.sepaul_archive 2025 results/sepaul-2025`, then `python -m trading_lab.cli ../research/xauusd/artifacts/ntp_sepaul_audit/oos_2025_config.json results/oos-2025`. The CLI generates report JSON, an HTML view and equity CSV.
