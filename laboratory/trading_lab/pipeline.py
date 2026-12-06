"""Research-only pipeline. Baseline long/flat engine; no live orders."""
import pandas as pd
from trading_lab.backtest import run_backtest
from trading_lab.strategies import generate_targets
from trading_lab.optimization import grid_search
from trading_lab.validation import walk_forward
from trading_lab.monte_carlo import bootstrap_returns
from trading_lab.risk import historical_tail_risk
from trading_lab.evaluation import (
    rank_oos_reports, compare_oos_to_baseline, ablation_study, selection_audit,
)

def research(bars, experiments, *, train_size, test_size, capital=10000.,
             fee_bps=10., slippage_bps=5., spread_bps=0., periods_per_year=365,
             simulations=1000, seed=42, ablation_variants=None,
             ablation_baseline=None, ablation_metric="net_profit", holdout_size=0, block_size=1,
             selection_audit_options=None):
    if not experiments:
        raise ValueError("Require at least one experiment")
    if type(holdout_size) is not int or holdout_size < 0 or holdout_size == 1:
        raise ValueError("Holdout size must be zero or at least two bars")
    costs = dict(capital=capital, fee_bps=fee_bps, slippage_bps=slippage_bps,
                 spread_bps=spread_bps, periods_per_year=periods_per_year)
    if holdout_size:
        ts = pd.to_datetime(bars.timestamp, utc=True)
        if ts.isna().any() or ts.duplicated().any() or not ts.is_monotonic_increasing:
            raise ValueError("Invalid chronology across holdout boundary")
        holdout = bars.iloc[-holdout_size:]
        bars = bars.iloc[:-holdout_size]
    reports = []
    for name, grid in experiments.items():
        result = walk_forward(bars, name, grid, train_size=train_size,
                              test_size=test_size, objective="net_profit",
                              backtest_kwargs=costs)
        folds, fold_returns = [], []
        for fold in result["folds"]:
            row = {k:v for k,v in fold.items() if k != "oos"}
            oos = fold["oos"]
            if oos is not None:
                equity = pd.Series([capital, *oos["equity"].tolist()])
                fold_returns.append(equity.pct_change().dropna().tolist())
                row["metrics"] = {k:v for k,v in oos.items() if k not in ("equity","closed_trade_pnl")}
                row["metrics"]["closed_trades"] = len(oos["closed_trade_pnl"])
                row["equity"] = [{"timestamp":str(t),"value":float(v)} for t,v in oos["equity"].items()]
            else:
                row["metrics"] = None
            folds.append(row)
        complete = bool(folds) and all(f["metrics"] is not None for f in folds)
        reports.append({"strategy":name,"folds":folds,"complete":complete,
                        "parameter_stability":result["parameter_stability"],
                        "unused_tail_bars":result["unused_tail_bars"],
                        "tail_risk_by_fold":[historical_tail_risk(rr) for rr in fold_returns] if complete else [],
                        "bootstrap_by_fold":[bootstrap_returns(rr, simulations=simulations, seed=seed+i,
                            capital=capital, horizon=len(rr), block_size=block_size) for i,rr in enumerate(fold_returns)] if complete else [],
                        "bootstrap_scope":"independent_fold_simulations_not_concatenated"})
    ablation = None
    if ablation_variants is not None:
        if ablation_baseline is None:
            raise ValueError("ablation_baseline is required when ablation_variants are supplied")
        ablation = ablation_study(bars, ablation_variants, baseline=ablation_baseline,
                                  train_size=train_size, test_size=test_size, metric=ablation_metric,
                                  backtest_kwargs=costs)
    baseline = next((r["strategy"] for r in reports if r["strategy"] == "buy_and_hold"), None)
    ranking = rank_oos_reports(reports)
    reserved = {}
    if holdout_size:
        assessment = {"start": str(holdout.timestamp.iloc[0]), "end": str(holdout.timestamp.iloc[-1]),
                      "bars": len(holdout), "status": "no_eligible_model"}
        if ranking:
            winner = ranking[0]["strategy"]
            train = bars.iloc[-train_size:]
            selected = grid_search(train, winner, experiments[winner], objective="net_profit",
                                   backtest_kwargs=costs)["best"]
            if selected is not None:
                segment = pd.concat([train, holdout])
                targets = generate_targets(winner, segment, **selected["params"])
                result = run_backtest(holdout, targets.iloc[len(train):], **costs)
                assessment.update(status="evaluated", strategy=winner, params=selected["params"],
                                  fit_end=str(train.timestamp.iloc[-1]),
                                  metrics={k: v for k, v in result.items()
                                           if k not in ("equity", "closed_trade_pnl")})
        reserved["terminal_holdout"] = assessment
    if selection_audit_options is not None:
        reserved["selection_audit"] = selection_audit(
            reports, baseline="buy_and_hold", **selection_audit_options,
        )
    return {**reserved, "scope":"research_only_independent_flat_start_oos",
            "engine":"baseline_long_flat","reports":reports,
            "ranking":ranking,
            "baseline_comparison":compare_oos_to_baseline(reports, baseline=baseline) if baseline else None,
            "ablation":ablation,
            "assumptions":{"capital_per_fold":capital,"fee_bps":fee_bps,
                           "slippage_bps":slippage_bps,"spread_bps":spread_bps,
                           "periods_per_year":periods_per_year,
                           "train_size":train_size,"test_size":test_size},
            "limitations":["Independent folds are not a continuous execution history",
                           "Bootstrap is not a forecast","Repeated OOS comparisons may overfit",
                           "Advanced execution engine not used"]}
