"""Research-only pipeline. Baseline long/flat engine; no live orders."""
import pandas as pd
from trading_lab.validation import walk_forward
from trading_lab.monte_carlo import bootstrap_returns
from trading_lab.risk import historical_tail_risk

def research(bars, experiments, *, train_size, test_size, capital=10000.,
             fee_bps=10., slippage_bps=5., periods_per_year=365,
             simulations=1000, seed=42):
    if not experiments:
        raise ValueError("Require at least one experiment")
    reports = []
    for name, grid in experiments.items():
        result = walk_forward(bars, name, grid, train_size=train_size,
                              test_size=test_size, objective="net_profit",
                              backtest_kwargs=dict(capital=capital, fee_bps=fee_bps,
                                  slippage_bps=slippage_bps, periods_per_year=periods_per_year))
        folds, fold_returns = [], []
        for fold in result["folds"]:
            row = {k:v for k,v in fold.items() if k != "oos"}
            oos = fold["oos"]
            if oos is not None:
                equity = pd.Series([capital, *oos["equity"].tolist()])
                fold_returns.append(equity.pct_change().dropna().tolist())
                row["metrics"] = {k:v for k,v in oos.items() if k not in ("equity","closed_trade_pnl")}\n                row["metrics"]["closed_trades"] = len(oos["closed_trade_pnl"])
                row["equity"] = [{"timestamp":str(t),"value":float(v)} for t,v in oos["equity"].items()]
            else:
                row["metrics"] = None
            folds.append(row)
        complete = bool(folds) and all(f["metrics"] is not None for f in folds)
        reports.append({"strategy":name,"folds":folds,"complete":complete,
                        "unused_tail_bars":result["unused_tail_bars"],
                        "tail_risk_by_fold":[historical_tail_risk(rr) for rr in fold_returns] if complete else [],
                        "bootstrap_by_fold":[bootstrap_returns(rr, simulations=simulations, seed=seed+i,
                            capital=capital, horizon=len(rr)) for i,rr in enumerate(fold_returns)] if complete else [],
                        "bootstrap_scope":"independent_fold_simulations_not_concatenated"})
    return {"scope":"research_only_independent_flat_start_oos",
            "engine":"baseline_long_flat","reports":reports,
            "assumptions":{"capital_per_fold":capital,"fee_bps":fee_bps,
                           "slippage_bps":slippage_bps,"periods_per_year":periods_per_year,
                           "train_size":train_size,"test_size":test_size},
            "limitations":["Independent folds are not a continuous execution history",
                           "Bootstrap is not a forecast","Repeated OOS comparisons may overfit",
                           "Advanced execution engine not used"]}
