import numpy as np
import pandas as pd
from fqsrs.validation import walk_forward_evaluate

def test_walk_forward_uses_chronological_test_windows():
    n = 240
    ts = pd.date_range("2024-01-01", periods=n, freq="min", tz="UTC")
    base = 2000 + np.sin(np.arange(n)/7) + np.arange(n)*0.005
    frame = pd.DataFrame({"timestamp":ts})
    for side, offset in (("bid",-0.1),("ask",0.1)):
        close = base + offset
        frame[f"open_{side}"] = close
        frame[f"high_{side}"] = close + 0.25
        frame[f"low_{side}"] = close - 0.25
        frame[f"close_{side}"] = close
    folds = walk_forward_evaluate(frame, test_bars=40, step_bars=40,
        warmup_bars=80, fast=4, slow=10, atr_period=5)
    assert len(folds) == 4
    assert folds[0]["test_start"] < folds[1]["test_start"]
    assert all(f["bars"] == 40 for f in folds)
