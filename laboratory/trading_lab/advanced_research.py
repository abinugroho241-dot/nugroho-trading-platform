"""Independent OOS folds using direction-aware strategies and execution."""
from itertools import product
from math import prod
import pandas as pd
from trading_lab.execution import simulate
from trading_lab.strategies import generate_targets
from trading_lab.xau_alignment import confirm_targets
from trading_lab.diagnostics import parameter_stability

def advanced_research(bars, strategy, grid, *, train_size, test_size,
                      direction="long", execution_kwargs=None, max_trials=1000,
                      confirmation_bars=None, confirmation_strategy=None,
                      confirmation_params=None, confirmation_direction=None,
                      confirmation_max_age_minutes=None):
    if direction not in ("long","short"):
        raise ValueError("Invalid direction")
    confirmation_requested=any(x is not None for x in (confirmation_bars,confirmation_strategy,
        confirmation_max_age_minutes,confirmation_direction)) or confirmation_params is not None
    if confirmation_requested and (confirmation_bars is None or confirmation_strategy is None
            or confirmation_max_age_minutes is None):
        raise ValueError("Confirmation bars, strategy, and maximum age are required together")
    if confirmation_requested and confirmation_direction not in (None,"long","short"):
        raise ValueError("Invalid confirmation direction")
    confirm_direction=confirmation_direction or direction
    confirm_params=confirmation_params or {}
    if confirmation_bars is not None:
        confirmation_ts=pd.to_datetime(confirmation_bars.timestamp,utc=True)
        if (confirmation_ts.isna().any() or confirmation_ts.duplicated().any()
                or not confirmation_ts.is_monotonic_increasing):
            raise ValueError("Invalid confirmation chronology")
    if any(type(n) is not int or n<2 for n in (train_size,test_size)) or len(bars)<train_size+test_size:
        raise ValueError("Invalid window sizes")
    ts=pd.to_datetime(bars.timestamp,utc=True)
    if ts.isna().any() or ts.duplicated().any() or not ts.is_monotonic_increasing:
        raise ValueError("Invalid chronology")
    keys=sorted(grid)
    values=[tuple(grid[k]) for k in keys]
    if any(not v for v in values) or not 1<=prod(map(len,values))<=max_trials:
        raise ValueError("Invalid grid size")
    candidates=[dict(zip(keys,c)) for c in product(*values)]
    kwargs=execution_kwargs or {}
    def targets_for(lower, name, params, end_timestamp):
        targets=generate_targets(name,lower,direction=direction,**params)
        if confirmation_bars is None:
            return targets
        available=confirmation_bars.loc[confirmation_ts<=pd.Timestamp(end_timestamp)]
        higher_targets=generate_targets(confirmation_strategy,available,
                                       direction=confirm_direction,**confirm_params)
        return confirm_targets(lower,targets,available,higher_targets,
                               max_age_minutes=confirmation_max_age_minutes)
    folds=[]
    for start in range(0,len(bars)-train_size-test_size+1,test_size):
        split=start+train_size
        end=split+test_size
        train=bars.iloc[start:split]
        test=bars.iloc[split:end]
        trials=[]
        for params in candidates:
            targets=targets_for(train,strategy,params,train.timestamp.iloc[-1])
            result=simulate(train,targets,**kwargs)
            trials.append((result["net_profit"],params))
        score,params=max(trials,key=lambda x:x[0])
        segment=bars.iloc[start:end]
        targets=targets_for(segment,strategy,params,segment.timestamp.iloc[-1])
        result=simulate(test,targets.iloc[train_size:],**kwargs)
        folds.append({"train_end":str(ts.iloc[split-1]),"test_start":str(ts.iloc[split]),
                      "test_end":str(ts.iloc[end-1]),"params":params,"train_profit":score,
                      "oos_profit":result["net_profit"],"trades":result["trades"],
                      "equity":[{"timestamp":str(t),"value":float(v)} for t,v in result["equity"].items()],
                      "open_side":result["open_side"]})
    return {"scope":"advanced_independent_flat_start_oos","direction":direction,
            "strategy":strategy,"folds":folds,"unused_tail_bars":(len(bars)-train_size)%test_size,
            "parameter_stability":parameter_stability(folds),
            "confirmation":({"strategy":confirmation_strategy,"direction":confirm_direction,
                             "params":confirm_params,"max_age_minutes":confirmation_max_age_minutes,
                             "timestamp_convention":"completed_utc_bar_close"}
                            if confirmation_bars is not None else None),
            "limitations":["No funding, borrow, or liquidity model",
                            "Configured stop-out intrabar order is approximate"]}
