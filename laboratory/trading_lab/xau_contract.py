"""Contract-aware sizing for research; all distances in USD/oz."""
from decimal import Decimal, ROUND_FLOOR
import math

def size_trade(equity, entry, stop, *, contract_size, min_lot, lot_step, leverage, risk_fraction=.01, roundtrip_cost_per_oz=0):
    vals=(equity,entry,stop,contract_size,min_lot,lot_step,leverage,risk_fraction,roundtrip_cost_per_oz)
    if not all(math.isfinite(x) for x in vals) or min(vals[:-1])<=0 or risk_fraction>1 or roundtrip_cost_per_oz<0 or entry==stop:
        raise ValueError("Invalid contract or risk inputs")
    d=lambda x: Decimal(str(x))
    risk=d(equity)*d(risk_fraction)
    per_lot=(abs(d(entry)-d(stop))+d(roundtrip_cost_per_oz))*d(contract_size)
    margin=d(entry)*d(contract_size)/d(leverage)
    cap=min(risk/per_lot,d(equity)/margin)
    lots=(cap/d(lot_step)).to_integral_value(rounding=ROUND_FLOOR)*d(lot_step)
    if lots<d(min_lot):
        return {"lots":0.0,"reason":"minimum_lot_infeasible","minimum_risk_capital":float(per_lot*d(min_lot)/d(risk_fraction)),"minimum_margin":float(margin*d(min_lot))}
    return {"lots":float(lots),"planned_loss":float(lots*per_lot),"margin":float(lots*margin),"reason":"sized"}
