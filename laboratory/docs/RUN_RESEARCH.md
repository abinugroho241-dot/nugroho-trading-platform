# Run research locally

From the laboratory directory, install dependencies with `python -m pip install .`.
Run `python -m trading_lab.cli experiment.json results/run-001`.
The output directory must not already exist.

Example experiment.json (replace data path and metadata with verified source information):

```json
{"data_path":"bars.csv","data":{"as_of":"2024-03-31T23:59:59Z","symbol":"BTCUSDT","market":"crypto","source":"verified local archive","timeframe":"1d"},"experiments":{"momentum":{"lookback":[2,5,10]},"buy_and_hold":{}},"research":{"train_size":30,"test_size":15,"simulations":1000}}
```

CSV requires timestamp (explicit timezone, completed bar), open, high, low, close; volume is optional. Baseline output: report.json, report.html (open locally), equity.csv.

For advanced mode set "mode":"advanced" and replace research with {"strategy":"momentum","grid":{"lookback":[2,5]},"train_size":30,"test_size":15,"direction":"long"}. Advanced output: report.json, summary.json, report.html and equity.csv. Bootstrap and tail risk are omitted when equity becomes nonpositive or returns are invalid.

Independent folds reset capital; do not interpret them as a continuous portfolio. Coverage endpoints do not establish continuity. No broker orders, no forecast guarantees. Advanced short simulation excludes margin, borrow and funding. Historical source verification and browser testing remain separate acceptance tasks.
