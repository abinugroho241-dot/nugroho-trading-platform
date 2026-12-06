"""Nonoverlapping OOS windows; independent flat-start folds."""
from trading_lab.optimization import grid_search
from trading_lab.strategies import generate_targets
from trading_lab.backtest import run_backtest
from trading_lab.diagnostics import parameter_stability
import pandas as pd

def walk_forward(bars, strategy, grid, *, train_size, test_size,
                 objective="sharpe", backtest_kwargs=None, max_trials=1000):
    if any(type(n) is not int or n < 2 for n in (train_size, test_size)):
        raise ValueError("Window sizes must be integers >= 2")
    if len(bars) < train_size + test_size:
        raise ValueError("Insufficient data")
    ts = pd.to_datetime(bars.timestamp, utc=True)
    if ts.isna().any() or ts.duplicated().any() or not ts.is_monotonic_increasing:
        raise ValueError("Invalid chronology")
    folds = []
    for start in range(0, len(bars)-train_size-test_size+1, test_size):
        split = start + train_size
        end = split + test_size
        train = bars.iloc[start:split]
        test = bars.iloc[split:end]
        opt = grid_search(train, strategy, grid, objective=objective,
                          max_trials=max_trials, backtest_kwargs=backtest_kwargs)
        fold = {"train_start": str(ts.iloc[start]), "train_end": str(ts.iloc[split-1]),
                "test_start": str(ts.iloc[split]), "test_end": str(ts.iloc[end-1]),
                "selected": opt["best"], "oos": None}
        if opt["best"] is not None:
            # Historical warmup is allowed; execution starts flat in each test window.
            targets = generate_targets(strategy, bars.iloc[start:end], **opt["best"]["params"])
            fold["oos"] = run_backtest(test, targets.iloc[train_size:], **(backtest_kwargs or {}))
        folds.append(fold)
    return {"folds": folds, "scope": "rolling_oos_independent_flat_start",
            "parameter_stability":parameter_stability(folds),
            "unused_tail_bars": (len(bars)-train_size) % test_size}
