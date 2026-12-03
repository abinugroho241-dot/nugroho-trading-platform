"""Performance and multiple-testing statistics."""
from __future__ import annotations
import math
import numpy as np
import pandas as pd

def performance_metrics(trades: pd.DataFrame) -> dict:
    if trades.empty:
        return {"trades": 0, "net_pnl": 0.0, "expectancy": None, "profit_factor": None, "max_drawdown": 0.0, "win_rate": None}
    pnl = trades["net_pnl"].astype(float)
    wins, losses = pnl[pnl > 0], pnl[pnl < 0]
    equity = pnl.cumsum()
    drawdown = equity - equity.cummax().clip(lower=0)
    gross_loss = abs(float(losses.sum()))
    return {
        "trades": int(len(pnl)), "net_pnl": float(pnl.sum()),
        "expectancy": float(pnl.mean()),
        "profit_factor": float(wins.sum() / gross_loss) if gross_loss else (math.inf if wins.sum() > 0 else None),
        "max_drawdown": float(drawdown.min()),
        "win_rate": float((pnl > 0).mean()),
        "average_win": float(wins.mean()) if len(wins) else None,
        "average_loss": float(losses.mean()) if len(losses) else None,
    }

def benjamini_hochberg(p_values: list[float], alpha: float = 0.05) -> list[bool]:
    """Benjamini-Hochberg FDR decisions, returned in original input order."""
    if not 0 < alpha < 1:
        raise ValueError("alpha must be between 0 and 1")
    p = np.asarray(p_values, dtype=float)
    if np.any(~np.isfinite(p)) or np.any((p < 0) | (p > 1)):
        raise ValueError("p-values must be finite and within [0, 1]")
    n = len(p)
    if n == 0:
        return []
    order = np.argsort(p)
    thresholds = alpha * np.arange(1, n + 1) / n
    passed = p[order] <= thresholds
    result = np.zeros(n, dtype=bool)
    if passed.any():
        cutoff = np.where(passed)[0].max()
        result[order[:cutoff + 1]] = True
    return result.tolist()
