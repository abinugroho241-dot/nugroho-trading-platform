# Local visual report dashboard

Open `laboratory/dashboard/index.html` in a modern browser. Choose `report.json` from a completed CLI run directory. The dashboard reads the file locally in the browser; it does not upload the file or connect to a broker.

Run research first:

```bash
cd laboratory
python -m pip install .
python -m trading_lab.cli experiment.json results/run-001
```

Then open the dashboard and load `results/run-001/report.json`.

This is a report viewer, not an in-browser strategy execution interface. The browser cannot run the Python research engine. Do not treat historical research or bootstrap diagnostics as forecasts or recommendations. Review source integrity, costs, fold independence and bias before interpreting metrics.
