"""Chronological walk-forward evaluation with explicit warm-up history."""
from __future__ import annotations
import pandas as pd
from .backtest import run_ema_crossover
from .metrics import performance_metrics

def walk_forward_evaluate(frame: pd.DataFrame, test_bars: int, step_bars: int | None = None,
                          warmup_bars: int = 100, **strategy_params):
    """Evaluate fixed, pre-declared parameters over sequential OOS windows.

    This helper does not optimize parameters. Any parameter search must occur
    strictly inside the training period and be separately recorded/corrected.
    """
    if test_bars < 1 or warmup_bars < 1:
        raise ValueError("test_bars and warmup_bars must be positive")
    step = test_bars if step_bars is None else step_bars
    if step < 1:
        raise ValueError("step_bars must be positive")
    x = frame.sort_values("timestamp").reset_index(drop=True)
    folds = []
    fold_id = 0
    start = warmup_bars
    while start < len(x):
        end = min(start + test_bars, len(x))
        history_start = max(0, start - warmup_bars)
        sample = x.iloc[history_start:end].copy()
        trades, _ = run_ema_crossover(sample, **strategy_params)
        test_start_time = x.timestamp.iloc[start]
        test_end_time = x.timestamp.iloc[end - 1]
        if not trades.empty:
            trades = trades[(trades.entry_time >= test_start_time) & (trades.entry_time <= test_end_time)].copy()
        folds.append({
            "fold": fold_id + 1,
            "test_start": str(test_start_time),
            "test_end": str(test_end_time),
            "bars": int(end - start),
            "metrics": performance_metrics(trades),
            "trades": trades,
        })
        fold_id += 1
        start += step
    return folds
