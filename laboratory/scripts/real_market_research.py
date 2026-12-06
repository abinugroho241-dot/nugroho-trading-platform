"""Public historical research acceptance probe, not a live trading system."""
import json
from pathlib import Path
from trading_lab.history import assemble_history, write_research_outputs
from trading_lab.cli import run_config

def main():
    root=Path("real_market_audit")
    bars,audit=assemble_history(symbol="BTCUSDT",timeframe="1d",
        start="2024-01-02T00:00:00Z",as_of="2024-03-31T00:00:00Z")
    if audit["data_integrity"]!="PRELIMINARY_PASS" or len(bars)!=90:
        raise RuntimeError("Unexpected historical coverage")
    paths=write_research_outputs(bars,audit,root)
    cfg={"data_path":paths["csv"],"data":{"as_of":"2024-03-31T00:00:00Z",
         "symbol":"BTCUSDT","market":"crypto","source":"Binance Spot checksum verified","timeframe":"1d"},
         "experiments":{"buy_and_hold":{},"momentum":{"lookback":[2,5,10]},"sma_cross":{"fast":[3,5],"slow":[10,15]}},
         "research":{"train_size":30,"test_size":15,"simulations":500}}
    baseline=run_config(cfg,root/"baseline")
    if not all(r["complete"] for r in baseline["reports"]):
        raise RuntimeError("Incomplete baseline folds")
    cfg.update(mode="advanced",research={"strategy":"momentum","grid":{"lookback":[2,5,10]},
        "train_size":30,"test_size":15})
    advanced=run_config(cfg,root/"advanced")
    if len(advanced["folds"])!=4:
        raise RuntimeError("Unexpected advanced fold count")
    print(json.dumps({"bars":len(bars),"sha256":audit["dataset_sha256"],
        "baseline":[{"strategy":r["strategy"],"folds":len(r["folds"])} for r in baseline["reports"]],
        "advanced_folds":len(advanced["folds"]),"scope":"historical smoke test only"},indent=2))

if __name__=="__main__":
    main()
