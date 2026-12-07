"""In-sample grid search only; rankings are not out-of-sample evidence."""
from itertools import product
from math import prod, isfinite
from trading_lab.backtest import run_backtest
from trading_lab.strategies import generate_targets

def grid_search(bars, strategy, grid, *, objective="sharpe", max_trials=1000, backtest_kwargs=None):
    if objective not in {"sharpe", "net_profit", "profit_factor", "win_rate", "max_drawdown"}:
        raise ValueError("Unsupported objective")
    if not isinstance(max_trials, int) or max_trials < 1:
        raise ValueError("Invalid trial limit")
    keys = sorted(grid)
    values = [tuple(grid[k]) for k in keys]
    if any(not v for v in values) or prod(map(len, values)) > max_trials:
        raise ValueError("Empty grid or trial limit exceeded")
    trials = []
    for combo in product(*values):
        params = dict(zip(keys, combo))
        try:
            targets = generate_targets(strategy, bars, **params)
            result = run_backtest(bars, targets, **(backtest_kwargs or {}))
            score = result[objective]
            valid = score is not None and isfinite(score)
            trials.append({"params": params, "score": score if valid else None,
                           "status": "ok" if valid else "undefined_objective"})
        except (ValueError, TypeError) as exc:
            trials.append({"params": params, "score": None, "status": "invalid", "error": str(exc)})
    ranked = sorted((t for t in trials if t["status"] == "ok"),
                    key=lambda t: t["score"], reverse=objective != "max_drawdown")
    return {"scope": "in_sample_only", "objective": objective, "trials": trials,
            "ranked": ranked, "best": ranked[0] if ranked else None}
