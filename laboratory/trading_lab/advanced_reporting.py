"""Adapt advanced research folds without crossing reset boundaries."""
import pandas as pd
from trading_lab.monte_carlo import bootstrap_returns
from trading_lab.risk import historical_tail_risk

def normalize_advanced(result, *, capital=10000., simulations=1000, seed=42, block_size=1):
    folds, fold_returns = [], []
    for f in result["folds"]:
        equity = pd.Series([capital, *[p["value"] for p in f["equity"]]])
        fold_returns.append(equity.pct_change().dropna().tolist())
        folds.append({**f, "selected":f["params"],
                      "metrics":{"net_profit":f["oos_profit"],
                                 "max_drawdown":float((1-equity/equity.cummax()).max()),
                                 "closed_trades":len(f["trades"]),
                                 "open_side":f["open_side"]}})
    valid = bool(fold_returns) and all(x >= -1 and x < float("inf") for rr in fold_returns for x in rr) and all(p["value"]>0 for f in folds for p in f["equity"])
    return {"scope":result["scope"],"engine":"advanced",
            "assumptions":{"capital_per_fold":capital,"direction":result["direction"]},
            "limitations":result["limitations"]+["Independent folds reset capital",
                "Bootstrap omitted if equity is nonpositive or returns invalid"],
            "reports":[{"strategy":result["strategy"],"folds":folds,
                        "complete":True,"unused_tail_bars":result["unused_tail_bars"],
                        "tail_risk_by_fold":[historical_tail_risk(rr) for rr in fold_returns] if valid else [],
                        "bootstrap_by_fold":[bootstrap_returns(rr,capital=capital,simulations=simulations,
                            seed=seed+i,horizon=len(rr),block_size=block_size) for i,rr in enumerate(fold_returns)] if valid else [],
                        "bootstrap_scope":"independent_fold_simulations_not_concatenated"}]}
