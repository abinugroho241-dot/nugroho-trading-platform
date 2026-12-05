"""Independent OOS folds using the advanced execution simulator."""
from itertools import product
from math import prod
import pandas as pd
from trading_lab.execution import simulate
from trading_lab.strategies import generate_targets

def advanced_research(bars, strategy, grid, *, train_size, test_size,
                      direction="long", execution_kwargs=None, max_trials=1000):
    if direction not in ("long","short"):
        raise ValueError("Invalid direction")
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
    sign=1 if direction=="long" else -1
    kwargs=execution_kwargs or {}
    folds=[]
    for start in range(0,len(bars)-train_size-test_size+1,test_size):
        split=start+train_size
        end=split+test_size
        train=bars.iloc[start:split]
        test=bars.iloc[split:end]
        trials=[]
        for params in candidates:
            targets=generate_targets(strategy,train,**params)*sign
            result=simulate(train,targets,**kwargs)
            trials.append((result["net_profit"],params))
        score,params=max(trials,key=lambda x:x[0])
        targets=generate_targets(strategy,bars.iloc[start:end],**params)*sign
        result=simulate(test,targets.iloc[train_size:],**kwargs)
        folds.append({"train_end":str(ts.iloc[split-1]),"test_start":str(ts.iloc[split]),
                      "test_end":str(ts.iloc[end-1]),"params":params,"train_profit":score,
                      "oos_profit":result["net_profit"],"trades":result["trades"],
                      "equity":[{"timestamp":str(t),"value":float(v)} for t,v in result["equity"].items()],
                      "open_side":result["open_side"]})
    return {"scope":"advanced_independent_flat_start_oos","direction":direction,
            "strategy":strategy,"folds":folds,"unused_tail_bars":(len(bars)-train_size)%test_size,
            "limitations":["Short direction inverts long signals; not an independent bearish strategy",
                           "No funding, borrow, margin liquidation or liquidity model"]}
