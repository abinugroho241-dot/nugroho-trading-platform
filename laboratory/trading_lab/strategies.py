"""Research-only long/flat strategy baselines using completed bars."""
import pandas as pd

def buy_and_hold(bars):
    return pd.Series(1, index=bars.index, dtype=int)

def sma_cross(bars, *, fast=10, slow=30):
    if not isinstance(fast, int) or not isinstance(slow, int) or not 0 < fast < slow:
        raise ValueError("Require integer windows 0 < fast < slow")
    close = bars["close"]
    a = close.rolling(fast, min_periods=fast).mean()
    b = close.rolling(slow, min_periods=slow).mean()
    return (a > b).astype(int)

def momentum(bars, *, lookback=20):
    if not isinstance(lookback, int) or lookback < 1:
        raise ValueError("Require positive integer lookback")
    return (bars["close"] > bars["close"].shift(lookback)).astype(int)

STRATEGIES = {"buy_and_hold": buy_and_hold, "sma_cross": sma_cross, "momentum": momentum}

def generate_targets(name, bars, **params):
    if name not in STRATEGIES:
        raise ValueError(f"Unknown strategy: {name}")
    return STRATEGIES[name](bars, **params)
