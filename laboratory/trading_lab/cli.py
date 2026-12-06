"""Run research from local data and JSON configuration; never place orders."""
import argparse
import json
from pathlib import Path
from trading_lab.data import load_ohlcv
from trading_lab.pipeline import research
from trading_lab.advanced_research import advanced_research
from trading_lab.advanced_reporting import normalize_advanced
from trading_lab.reporting import render_html, export_csv

def run_config(config, output):
    mode = config.get("mode", "baseline")
    options = config["research"]
    basis = config["data"].get("price_basis", "unspecified")
    if basis in ("bid", "ask", "trade"):
        spreads = []
        if mode in ("baseline", "comparison"):
            spreads.append(options.get("spread_bps", 0))
        if mode in ("comparison", "advanced_batch"):
            spreads.append(config.get("execution", {}).get("spread_bps", options.get("spread_bps", 0)))
        if mode == "advanced":
            spreads.append((options.get("execution_kwargs") or {}).get("spread_bps", 0))
        if any(spread != 0 for spread in spreads):
            raise ValueError("Fixed spread requires midpoint OHLC; use observed bid/ask quotes or zero spread")
    bars, quality = load_ohlcv(config["data_path"], **config["data"])
    output = Path(output)
    if mode == "baseline":
        report = research(bars, config["experiments"], **config["research"])
        report["data_quality"] = quality
        artifacts = {"report.json": json.dumps(report, indent=2, allow_nan=False),
                     "report.html": render_html(report), "equity.csv": export_csv(report)}
    elif mode in ("comparison", "advanced_batch"):
        opts = config["research"]
        if opts.get("holdout_size", 0):
            raise ValueError("Terminal holdout is supported in baseline mode only")
        execution = {k:opts[k] for k in ("capital","fee_bps","slippage_bps","spread_bps") if k in opts}
        execution.update(config.get("execution", {}))
        reports = []
        if mode == "comparison":
            baseline = research(bars, config["experiments"], **opts)
            reports.extend({**r, "strategy":r["strategy"]+" / baseline"} for r in baseline["reports"])
        for strategy, grid in config["experiments"].items():
            result = advanced_research(bars, strategy, grid, train_size=opts["train_size"], test_size=opts["test_size"], execution_kwargs=execution)
            normalized = normalize_advanced(result, capital=opts["capital"], simulations=opts["simulations"],
                                            block_size=opts.get("block_size",1))
            reports.extend({**r, "strategy":r["strategy"]+" / advanced"} for r in normalized["reports"])
        report = {"engine":mode,"scope":"independent_oos","reports":reports,"data_quality":quality,"assumptions":{**opts, "capital_per_fold":opts["capital"], "execution":execution},"limitations":["Different execution and sizing models; independent folds reset capital."]}
        artifacts = {"report.json":json.dumps(report, indent=2, allow_nan=False), "report.html":render_html(report), "equity.csv":export_csv(report)}
    elif mode == "advanced":
        report = advanced_research(bars, **config["research"])
        report["data_quality"] = quality
        normalized = normalize_advanced(report, capital=(config["research"].get("execution_kwargs") or {}).get("capital",10000.),
                                        **config.get("bootstrap", {}))
        normalized["data_quality"] = quality
        artifacts = {"report.json": json.dumps(report, indent=2, allow_nan=False),
                     "report.html": render_html(normalized), "equity.csv": export_csv(normalized),
                     "summary.json": json.dumps(normalized, indent=2, allow_nan=False)}
    else:
        raise ValueError("Unknown research mode")
    output.mkdir(parents=True, exist_ok=False)
    for name, content in artifacts.items():
        (output / name).write_text(content, encoding="utf-8")
    return report

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    run_config(json.loads(args.config.read_text(encoding="utf-8")), args.output)

if __name__ == "__main__":
    main()
