"""Research-only empirical block bootstrap of periodic net returns."""
import math
import numpy as np

def bootstrap_returns(returns, *, simulations=1000, horizon=None, block_size=1,
                      seed=42, capital=10000., drawdown_threshold=.2):
    r = np.asarray(returns, dtype=float)
    if r.ndim != 1 or not len(r) or not np.isfinite(r).all() or (r < -1).any():
        raise ValueError("Require finite one-dimensional returns >= -1")
    horizon = len(r) if horizon is None else horizon
    if any(type(x) is not int or x < 1 for x in (simulations, horizon, block_size)):
        raise ValueError("Invalid simulation dimensions")
    if block_size > len(r) or simulations * horizon > 5_000_000:
        raise ValueError("Simulation budget or block size exceeded")
    if not math.isfinite(capital) or capital <= 0 or not 0 <= drawdown_threshold <= 1:
        raise ValueError("Invalid capital or threshold")
    rng = np.random.default_rng(seed)
    starts = rng.integers(0, len(r)-block_size+1, size=(simulations, math.ceil(horizon/block_size)))
    samples = r[(starts[:,:,None] + np.arange(block_size)).reshape(simulations,-1)[:,:horizon]]
    with np.errstate(over="raise", invalid="raise"):
        equity = np.concatenate([np.full((simulations,1), capital), capital*np.cumprod(1+samples, axis=1)], axis=1)
        dd = (1-equity/np.maximum.accumulate(equity, axis=1)).max(axis=1)
    terminal = equity[:,-1]
    def quantiles(a):
        return dict(zip(("p05","p50","p95"), map(float,np.quantile(a,[.05,.5,.95]))))
    return {"terminal_equity":quantiles(terminal), "max_drawdown":quantiles(dd),
            "loss_frequency":float(np.mean(terminal < capital)),
            "drawdown_exceedance_frequency":float(np.mean(dd >= drawdown_threshold)),
            "simulations":simulations,"horizon":horizon,"block_size":block_size,"seed":seed,
            "scope":"empirical_bootstrap_not_forecast"}
