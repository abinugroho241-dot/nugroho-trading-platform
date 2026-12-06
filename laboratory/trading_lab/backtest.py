"""Research-only long/flat backtest. Close signals execute at next bar open."""
import math
import pandas as pd

def run_backtest(bars, targets, *, capital=10000.0, fee_bps=10.0,
                 slippage_bps=5.0, spread_bps=0.0, periods_per_year=365):
    """Targets are 0/1 decisions at bar close, aligned to bars by index.
    Open positions are marked to market at final close, not forcibly sold.
    """
    if not all(math.isfinite(x) for x in (capital, fee_bps, slippage_bps, spread_bps, periods_per_year)):
        raise ValueError("Nonfinite parameters")
    roundtrip_cost_bps=2*(fee_bps+slippage_bps)+spread_bps
    if (capital <= 0 or not 0 <= fee_bps < 10000
            or not 0 <= slippage_bps < 10000 or not 0 <= spread_bps < 10000
            or roundtrip_cost_bps>=10000 or periods_per_year <= 0):
        raise ValueError("Invalid parameters")
    if bars.empty or not bars.index.equals(targets.index) or not targets.isin([0, 1]).all():
        raise ValueError("Invalid or misaligned targets")
    ts = pd.to_datetime(bars.timestamp, utc=True)
    if ts.isna().any() or ts.duplicated().any() or not ts.is_monotonic_increasing:
        raise ValueError("Invalid timestamps")
    if any(not math.isfinite(x) or x <= 0 for x in bars[['open','close']].to_numpy().ravel()):
        raise ValueError("Invalid prices")
    fee, slip, half_spread = fee_bps / 10000, slippage_bps / 10000, spread_bps / 20000
    cash, qty, entry = float(capital), 0.0, 0.0
    equity, trades = [], []
    for i, bar in enumerate(bars.itertuples(index=False)):
        target = int(targets.iloc[i-1]) if i else 0
        if target and not qty:
            price = bar.open * (1 + slip + half_spread)
            entry = cash
            qty = cash / (price * (1 + fee))
            cash = 0.0
        elif not target and qty:
            cash = qty * bar.open * (1 - slip - half_spread) * (1 - fee)
            trades.append(cash - entry)
            qty = 0.0
        equity.append(cash + qty * bar.close * (1 - half_spread))
    curve = pd.Series(equity, index=ts, name="equity")
    values = pd.Series([capital, *equity])
    returns = values.pct_change().dropna()
    std = returns.std()
    gains = sum(x for x in trades if x > 0)
    losses = -sum(x for x in trades if x < 0)
    return {"equity": curve, "closed_trade_pnl": trades,
            "open_position": bool(qty), "net_profit": equity[-1] - capital,
            "max_drawdown": float((1 - values / values.cummax()).max()),
            "sharpe": float(returns.mean() / std * math.sqrt(periods_per_year)) if pd.notna(std) and std > 0 else None,
            "profit_factor": gains / losses if losses else None,
            "win_rate": sum(x > 0 for x in trades) / len(trades) if trades else None}
