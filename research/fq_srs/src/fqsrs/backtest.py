"""Conservative bar-based EMA crossover research backtest.

Signals are formed at a completed bar close and filled at the next bar open.
If stop and target are both touched in one OHLC bar, stop is assumed first.
This is not tick-level execution simulation.
"""
from __future__ import annotations
import numpy as np
import pandas as pd
from .metrics import performance_metrics

def _ema(s: pd.Series, span: int) -> pd.Series:
    return s.ewm(span=span, adjust=False, min_periods=span).mean()

def _atr(frame: pd.DataFrame, period: int) -> pd.Series:
    high = (frame.high_bid + frame.high_ask) / 2
    low = (frame.low_bid + frame.low_ask) / 2
    close = ((frame.close_bid + frame.close_ask) / 2)
    prev = close.shift()
    tr = pd.concat([high-low, (high-prev).abs(), (low-prev).abs()], axis=1).max(axis=1)
    return tr.rolling(period, min_periods=period).mean()

def run_ema_crossover(frame: pd.DataFrame, fast: int = 12, slow: int = 26,
                      atr_period: int = 14, stop_atr: float = 1.5,
                      target_atr: float = 2.0, max_hold_bars: int = 30,
                      units: float = 1.0, slippage: float = 0.0,
                      commission_per_side: float = 0.0) -> tuple[pd.DataFrame, dict]:
    if not (2 <= fast < slow and atr_period >= 2 and stop_atr > 0 and target_atr > 0 and max_hold_bars >= 1 and units > 0 and slippage >= 0 and commission_per_side >= 0):
        raise ValueError("Invalid strategy or cost parameters")
    required = ["timestamp"] + [f"{c}_{s}" for s in ("bid", "ask") for c in ("open","high","low","close")]
    missing = [c for c in required if c not in frame]
    if missing:
        raise ValueError(f"Missing columns: {missing}")
    x = frame.copy().reset_index(drop=True)
    mid = (x.close_bid + x.close_ask) / 2
    ef, es = _ema(mid, fast), _ema(mid, slow)
    atr = _atr(x, atr_period)
    signal = np.where((ef > es) & (ef.shift() <= es.shift()), 1,
             np.where((ef < es) & (ef.shift() >= es.shift()), -1, 0))
    trades = []
    i = 0
    while i < len(x) - 1:
        if signal[i] == 0 or not np.isfinite(atr.iloc[i]) or atr.iloc[i] <= 0:
            i += 1
            continue
        side = int(signal[i])
        entry_i = i + 1
        entry = float(x.open_ask.iloc[entry_i] if side == 1 else x.open_bid.iloc[entry_i])
        entry += slippage if side == 1 else -slippage
        risk = float(atr.iloc[i] * stop_atr)
        stop = entry - side * risk
        target = entry + side * risk * target_atr
        exit_i, exit_price, reason = None, None, "time"
        last_i = min(len(x)-1, entry_i + max_hold_bars - 1)
        for j in range(entry_i, last_i + 1):
            if side == 1:
                hit_stop = x.low_bid.iloc[j] <= stop
                hit_target = x.high_bid.iloc[j] >= target
                raw_exit = float(x.open_bid.iloc[j]) if x.open_bid.iloc[j] <= stop else stop if hit_stop else target if hit_target else None
            else:
                hit_stop = x.high_ask.iloc[j] >= stop
                hit_target = x.low_ask.iloc[j] <= target
                raw_exit = float(x.open_ask.iloc[j]) if x.open_ask.iloc[j] >= stop else stop if hit_stop else target if hit_target else None
            if hit_stop or hit_target:
                exit_i, exit_price = j, raw_exit
                reason = "stop" if hit_stop else "target"
                break
        if exit_i is None:
            exit_i = last_i
            exit_price = float(x.close_bid.iloc[last_i] if side == 1 else x.close_ask.iloc[last_i])
        exit_price = float(exit_price) - slippage if side == 1 else float(exit_price) + slippage
        gross = (exit_price - entry) * side * units
        costs = 2 * commission_per_side * units
        trades.append({
            "entry_time": x.timestamp.iloc[entry_i], "exit_time": x.timestamp.iloc[exit_i],
            "side": "long" if side == 1 else "short", "entry_price": entry,
            "exit_price": exit_price, "stop_price": stop, "target_price": target,
            "exit_reason": reason, "bars_held": int(exit_i-entry_i+1),
            "gross_pnl": gross, "costs": costs, "net_pnl": gross-costs,
            "risk_distance": risk,
        })
        i = exit_i + 1
    result = pd.DataFrame(trades)
    return result, performance_metrics(result)

def chronological_split(frame: pd.DataFrame, train_fraction: float = 0.6, validation_fraction: float = 0.2):
    if not 0 < train_fraction < 1 or not 0 < validation_fraction < 1 or train_fraction + validation_fraction >= 1:
        raise ValueError("Fractions must be positive and sum to less than one")
    n = len(frame)
    a, b = int(n*train_fraction), int(n*(train_fraction+validation_fraction))
    return frame.iloc[:a].copy(), frame.iloc[a:b].copy(), frame.iloc[b:].copy()
