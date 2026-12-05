import json
from pathlib import Path
from trading_lab.history import assemble_history
from trading_lab.advanced_research import advanced_research
from trading_lab.advanced_reporting import normalize_advanced
from trading_lab.reporting import render_html,export_csv
import pandas as pd

bars,audit=assemble_history(symbol="BTCUSDT",timeframe="1d",start="2017-08-01T00:00:00Z",as_of="2023-12-31T23:59:59.999Z")
assert audit["data_integrity"]=="PRELIMINARY_PASS"
assert bars.timestamp.iloc[0].month==8 and bars.timestamp.iloc[0].year==2017
assert bars.timestamp.iloc[-1].date().isoformat()=="2023-12-31"
execution=dict(capital=100.,risk_fraction=.01,stop_fraction=.02,take_fraction=.04,fee_bps=10.,slippage_bps=5.)
result=advanced_research(bars,"sma_cross",{"fast":[5,10,20,30,50],"slow":[60,100,150,200,250]},train_size=365,test_size=90,execution_kwargs=execution)
report=normalize_advanced(result,capital=100.,simulations=1000)
report["assumptions"].update(execution)
report["data_audit"]=audit
r=report["reports"][0]
assert len(r["bootstrap_by_fold"])==len(r["folds"])
for f in r["folds"]:
    e=pd.Series([100.,*[p["value"] for p in f["equity"]]])
    rr=e.pct_change().dropna()
    f["metrics"]["sharpe"]=float(rr.mean()/rr.std()*365**.5) if rr.std()>0 else None
root=Path("btc_sma_research");root.mkdir()
(root/"report.json").write_text(json.dumps(report,allow_nan=False,indent=2))
(root/"report.html").write_text(render_html(report))
(root/"equity.csv").write_text(export_csv(report))
print("RESEARCH_RESULT "+json.dumps({"bars":len(bars),"first":audit["actual_start_utc"],"last":audit["actual_end_utc"],"hash":audit["dataset_sha256"],"unused":result["unused_tail_bars"],"folds":[{"start":f["test_start"],"end":f["test_end"],"params":f["params"],"metrics":f["metrics"],"trades":f["trades"],"equity_sample":[p["value"] for p in f["equity"][::15]],"last_equity":f["equity"][-1]["value"],"mc":m} for f,m in zip(r["folds"],r["bootstrap_by_fold"])]},allow_nan=False))
