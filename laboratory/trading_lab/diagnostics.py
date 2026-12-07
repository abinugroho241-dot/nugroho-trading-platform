"""Descriptive research diagnostics; no automatic profitability verdicts."""
from collections import Counter
import math

def parameter_stability(folds):
    """Summarize selected parameter frequencies across independent folds.

    Accepts advanced folds with ``params`` or baseline walk-forward folds with
    ``selected.params``. Shares and entropy are descriptive, not pass thresholds.
    """
    selected=[]
    for fold in folds:
        params=fold.get("params")
        if params is None:
            result=fold.get("selected") or {}
            params=result.get("params")
        if params is not None:
            if not isinstance(params,dict):
                raise ValueError("Fold parameters must be objects")
            selected.append(params)
    if not selected:
        return {"status":"unavailable","folds":0,"parameters":{},
                "interpretation":"No parameter selections are available"}
    names=sorted({name for params in selected for name in params})
    report={}
    for name in names:
        values=[params[name] for params in selected if name in params]
        labels=[(type(value).__name__,repr(value)) for value in values]
        counts=Counter(labels)
        shares=[count/len(values) for count in counts.values()]
        entropy=-sum(share*math.log(share) for share in shares if share>0)
        normalized_entropy=(entropy/math.log(len(shares))) if len(shares)>1 else 0.0
        frequencies=[]
        seen=set()
        for value,label in zip(values,labels):
            if label in seen:
                continue
            seen.add(label)
            frequencies.append({"value":value,"count":counts[label],
                                "share":counts[label]/len(values)})
        report[name]={"selected_folds":len(values),"distinct_values":len(counts),
                      "dominant_share":max(shares),"normalized_entropy":normalized_entropy,
                      "stable_selection":len(counts)==1,"frequencies":frequencies}
    return {"status":"descriptive","folds":len(selected),"parameters":report,
            "interpretation":"No universal stability threshold is applied; parameter stability alone does not establish predictive validity"}
