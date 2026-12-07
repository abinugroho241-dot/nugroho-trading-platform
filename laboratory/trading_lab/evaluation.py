"""Paired out-of-sample ranking, baseline comparisons, and ablation studies."""
import math
import pandas as pd

from trading_lab.backtest import run_backtest

METRICS = {"net_profit", "max_drawdown", "sharpe", "profit_factor", "win_rate"}


def _value(fold, metric):
    metrics = fold.get("metrics") or {}
    value = metrics.get(metric)
    return float(value) if isinstance(value, (int, float)) and math.isfinite(value) else None


def rank_oos_reports(reports, *, metric="net_profit"):
    """Rank only complete reports using the mean of their independent OOS folds."""
    if metric not in METRICS:
        raise ValueError("Unsupported ranking metric")
    ranked = []
    for report in reports:
        folds = report.get("folds", [])
        values = [_value(fold, metric) for fold in folds]
        if not report.get("complete") or not values or any(v is None for v in values):
            continue
        ranked.append({"strategy": report["strategy"], "metric": metric,
                       "mean_oos": sum(values) / len(values), "folds": len(values),
                       "profitable_folds": sum(v > 0 for v in values) if metric == "net_profit" else None})
    ranked.sort(key=lambda row: row["mean_oos"], reverse=metric != "max_drawdown")
    for rank, row in enumerate(ranked, 1):
        row["rank"] = rank
    return ranked


def compare_oos_to_baseline(reports, *, baseline, metric="net_profit"):
    """Compute paired fold deltas against a named report with matching test windows."""
    if metric not in METRICS:
        raise ValueError("Unsupported comparison metric")
    by_name = {report.get("strategy"): report for report in reports}
    base = by_name.get(baseline)
    if not base or not base.get("complete"):
        return {"baseline": baseline, "metric": metric, "status": "baseline_unavailable", "comparisons": []}
    base_folds = {(f.get("test_start"), f.get("test_end")): f for f in base.get("folds", [])}
    comparisons = []
    for report in reports:
        name = report.get("strategy")
        if name == baseline or not report.get("complete"):
            continue
        deltas = []
        for fold in report.get("folds", []):
            key = (fold.get("test_start"), fold.get("test_end"))
            other = base_folds.get(key)
            value, base_value = _value(fold, metric), _value(other or {}, metric)
            if value is not None and base_value is not None:
                deltas.append({"test_start": key[0], "test_end": key[1], "delta": value-base_value})
        if deltas:
            values = [d["delta"] for d in deltas]
            comparisons.append({"strategy": name, "baseline": baseline, "metric": metric,
                                "folds": deltas, "mean_delta": sum(values)/len(values),
                                "better_folds": sum(d > 0 for d in values) if metric != "max_drawdown" else sum(d < 0 for d in values)})
    return {"baseline": baseline, "metric": metric, "status": "ok" if comparisons else "no_paired_folds",
            "comparisons": comparisons}


def ablation_study(bars, variants, *, baseline, train_size, test_size,
                   metric="net_profit", backtest_kwargs=None):
    """Compare named target generators on identical chronological OOS folds.

    Each callable receives only the data available up to that fold's test end.
    Callables must be causal and return a 0/1 target Series indexed like that prefix.
    """
    if metric not in METRICS or baseline not in variants or len(variants) < 2:
        raise ValueError("Require a valid metric, baseline, and at least one variant")
    if any(not callable(fn) for fn in variants.values()):
        raise ValueError("Every ablation variant must be callable")
    if any(type(n) is not int or n < 2 for n in (train_size, test_size)) or len(bars) < train_size + test_size:
        raise ValueError("Invalid ablation window sizes")
    ts = pd.to_datetime(bars.timestamp, utc=True)
    if ts.isna().any() or ts.duplicated().any() or not ts.is_monotonic_increasing:
        raise ValueError("Invalid chronology")
    rows = {name: [] for name in variants}
    for start in range(0, len(bars)-train_size-test_size+1, test_size):
        split, end = start+train_size, start+train_size+test_size
        prefix = bars.iloc[:end]
        test = bars.iloc[split:end]
        for name, generator in variants.items():
            targets = generator(prefix)
            if not isinstance(targets, pd.Series) or not targets.index.equals(prefix.index) or not targets.isin([0, 1]).all():
                raise ValueError(f"Invalid targets from ablation variant: {name}")
            result = run_backtest(test, targets.iloc[split:end], **(backtest_kwargs or {}))
            rows[name].append({"train_start": str(ts.iloc[start]), "train_end": str(ts.iloc[split-1]),
                               "test_start": str(ts.iloc[split]), "test_end": str(ts.iloc[end-1]),
                               "metrics": {k: v for k, v in result.items() if k not in ("equity", "closed_trade_pnl")}})
    base_by_window = {(f["test_start"], f["test_end"]): _value(f, metric) for f in rows[baseline]}
    comparisons = {}
    for name, folds in rows.items():
        if name == baseline:
            continue
        deltas = []
        for fold in folds:
            base_value = base_by_window[(fold["test_start"], fold["test_end"])]
            value = _value(fold, metric)
            if value is not None and base_value is not None:
                deltas.append({"test_start": fold["test_start"], "test_end": fold["test_end"],
                               "delta": value-base_value})
        comparisons[name] = {"baseline": baseline, "metric": metric, "folds": deltas,
                             "mean_delta": sum(d["delta"] for d in deltas)/len(deltas) if deltas else None,
                             "better_folds": sum(d["delta"] > 0 for d in deltas) if metric != "max_drawdown" else sum(d["delta"] < 0 for d in deltas)}
    return {"scope": "paired_walk_forward_oos_ablation", "baseline": baseline, "metric": metric,
            "variants": rows, "comparisons": comparisons,
            "limitations": ["Each fold resets capital and is not a continuous portfolio",
                            "Target generators must be independently reviewed for causal feature construction"]}


def selection_audit(reports, *, baseline, block_size, simulations=1999, seed=42):
    """Joint centered circular-block resampling of paired OOS profit deltas."""
    import numpy as np

    if type(block_size) is not int or block_size < 1:
        raise ValueError("Selection audit requires a positive block size")
    if type(simulations) is not int or not 99 <= simulations <= 9999:
        raise ValueError("Selection audit requires 99–9999 simulations")
    names = [r.get("strategy") for r in reports]
    if any(not isinstance(name, str) or not name.strip() for name in names):
        raise ValueError("Selection audit requires nonempty strategy identifiers")
    if len(set(names)) != len(names):
        raise ValueError("Selection audit requires unique strategy identifiers")
    paired = compare_oos_to_baseline(reports, baseline=baseline)
    reference = next((r for r in reports if r["strategy"] == baseline), None)
    windows = [(f["test_start"], f["test_end"]) for f in reference["folds"]] if reference else []
    models = paired["comparisons"]
    report = {
        "method": "centered_circular_block_bootstrap_max_mean",
        "baseline": baseline, "folds": len(windows), "block_size": block_size,
        "simulations": simulations, "seed": seed,
        "scope": "conditional_on_submitted_strategy_family_and_walk_forward_folds",
    }
    if (paired["status"] != "ok" or len(models) != len(reports) - 1
            or any([(d["test_start"], d["test_end"]) for d in m["folds"]] != windows for m in models)):
        return {**report, "status": "incomplete_paired_family"}
    parsed = [(pd.Timestamp(start), pd.Timestamp(end)) for start, end in windows]
    if (any(pd.isna(start) or pd.isna(end) or start > end for start, end in parsed)
            or any(end >= following_start for (_, end), (following_start, _) in zip(parsed, parsed[1:]))):
        raise ValueError("Selection audit requires ordered, nonoverlapping test folds")
    if len(windows) < max(8, 2 * block_size):
        return {**report, "status": "insufficient_folds"}
    if simulations * len(windows) * len(models) > 5_000_000:
        raise ValueError("Selection audit simulation budget exceeded")

    samples = np.array([[d["delta"] for d in m["folds"]] for m in models], dtype=float).T
    if not np.isfinite(samples).all():
        raise ValueError("Selection audit requires finite paired deltas")
    means = samples.mean(axis=0)
    if not np.isfinite(means).all():
        raise ValueError("Selection audit requires finite mean deltas")
    centered = samples - means
    rng = np.random.default_rng(seed)
    starts = rng.integers(len(windows), size=(simulations, math.ceil(len(windows) / block_size)))
    indices = (starts[:, :, None] + np.arange(block_size)).reshape(simulations, -1)
    indices = indices[:, :len(windows)] % len(windows)
    null_max = centered[indices].mean(axis=1).max(axis=1)
    adjusted = (1 + (null_max[:, None] >= means).sum(axis=0)) / (simulations + 1)
    return {
        **report, "status": "evaluated", "family_size": len(models),
        "family_p_value": float(adjusted[np.argmax(means)]),
        "comparisons": [
            {"strategy": m["strategy"], "mean_paired_oos_profit_delta": float(mean),
             "max_statistic_adjusted_p": float(p)}
            for m, mean, p in zip(models, means, adjusted)
        ],
        "limitations": [
            "Block size and candidate family must be fixed before evaluation.",
            "Inference is approximate and depends on representative folds and local serial dependence.",
            "Does not correct for omitted strategy families, repeated research, or holdout reuse.",
        ],
    }
