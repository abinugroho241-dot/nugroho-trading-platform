"""Research-only risk calculations; sizing is not an execution guarantee.

``cost_bps`` is a one-side proportional cost rate applied at both entry and
stop prices when estimating loss. It is also included once in the exposure
cap, so callers should pass a per-side rate, not a round-trip total.
"""
import math
import numpy as np

def position_size(equity, entry, stop, *, risk_fraction=.01, max_exposure=1., cost_bps=0.):
    if not all(math.isfinite(x) for x in (equity,entry,stop,risk_fraction,max_exposure,cost_bps)):
        raise ValueError("Nonfinite inputs")
    if min(equity,entry,stop) <= 0 or entry == stop or not 0 < risk_fraction <= 1 or not 0 < max_exposure <= 1 or not 0 <= cost_bps < 10000:
        raise ValueError("Invalid sizing inputs")
    per_unit = abs(entry-stop) + (entry+stop)*cost_bps/10000
    qty = min(equity*risk_fraction/per_unit, equity*max_exposure/(entry*(1+cost_bps/10000)))
    return {"quantity":qty,"notional":qty*entry,"estimated_stop_loss":qty*per_unit,
            "risk_budget":equity*risk_fraction,"side":"long" if stop < entry else "short",
            "limitation":"Gap, liquidity, borrow and funding risks not modeled"}

def historical_tail_risk(returns, *, confidence=.95):
    r = np.asarray(returns,dtype=float)
    if r.ndim != 1 or not len(r) or not np.isfinite(r).all() or not 0 < confidence < 1:
        raise ValueError("Invalid return sample or confidence")
    losses = -r
    n = max(1, math.ceil(len(r)*(1-confidence)-1e-12))
    tail = np.sort(losses)[-n:]
    return {"var":float(tail[0]),"expected_shortfall":float(tail.mean()),
            "confidence":confidence,"observations":len(r),"tail_observations":n,
            "method":"empirical_worst_ceil_tail"}
