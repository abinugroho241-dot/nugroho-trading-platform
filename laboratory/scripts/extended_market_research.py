"""Extended historical smoke test across BTC and ETH; no live trading."""
import json
from pathlib import Path
from trading_lab.history import assemble_history,write_research_outputs
from trading_lab.cli import run_config

def main():
    for symbol in ("BTCUSDT","ETHUSDT"):
        root=Path("extended_market_audit")/symbol
        bars,audit=assemble_history(symbol=symbol,timeframe="1d",
            start="2021-01-02T00:00:00Z",as_of="2023-12-31T00:00:00Z")
        if len(bars)!=1094 or audit["data_integrity"]!="PRELIMINARY_PASS":
            raise RuntimeError("Unexpected historical coverage")
        paths=write_research_outputs(bars,audit,root)
        cfg={"data_path":paths["csv"],"data":{"as_of":"2023-12-31T00:00:00Z",
             "symbol":symbol,"market":"crypto","source":"Binance Spot checksum verified","timeframe":"1d"},
             "experiments":{"buy_and_hold":{},"momentum":{"lookback":[10,20,40]},"sma_cross":{"fast":[10,20],"slow":[50,100]}},
             "research":{"train_size":365,"test_size":90,"simulations":500}}
        report=run_config(cfg,root/"baseline")
        if not all(r["complete"] for r in report["reports"]):
            raise RuntimeError("Incomplete folds")
        print(json.dumps({"symbol":symbol,"bars":len(bars),"sha256":audit["dataset_sha256"],
             "strategies":[{"name":r["strategy"],"folds":len(r["folds"]),
              "fold_metrics":[f["metrics"] for f in r["folds"]],"bootstrap_by_fold":r["bootstrap_by_fold"]} for r in report["reports"]]},allow_nan=False))
if __name__=="__main__":
    main()
