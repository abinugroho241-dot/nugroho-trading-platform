"""Research-only long/short strategy baselines using completed bars."""
import pandas as pd

def buy_and_hold(bars, *, direction="long"):
    return pd.Series(1 if direction == "long" else -1, index=bars.index, dtype=int)

def sma_cross(bars, *, fast=10, slow=30, direction="long"):
    if not isinstance(fast, int) or not isinstance(slow, int) or not 0 < fast < slow:
        raise ValueError("Require integer windows 0 < fast < slow")
    close = bars["close"]
    a = close.rolling(fast, min_periods=fast).mean()
    b = close.rolling(slow, min_periods=slow).mean()
    if direction == "long":
        return (a > b).astype(int)
    return -(a < b).astype(int)

def momentum(bars, *, lookback=20, direction="long"):
    if not isinstance(lookback, int) or lookback < 1:
        raise ValueError("Require positive integer lookback")
    close = bars["close"]
    if direction == "long":
        return (close > close.shift(lookback)).astype(int)
    return -(close < close.shift(lookback)).astype(int)

STRATEGIES = {"buy_and_hold": buy_and_hold, "sma_cross": sma_cross, "momentum": momentum}

def generate_targets(name, bars, *, direction="long", **params):
    if name not in STRATEGIES:
        raise ValueError(f"Unknown strategy: {name}")
    if direction not in ("long", "short"):
        raise ValueError("Direction must be 'long' or 'short'")
    return STRATEGIES[name](bars, direction=direction, **params)
