"""Real public source probe; no broker API keys and no trade execution."""
import json
from pathlib import Path
from trading_lab.history import assemble_history,write_research_outputs

if __name__=="__main__":
    data,report=assemble_history(symbol="BTCUSDT",timeframe="1d",
        start="2024-01-02T00:00:00Z",as_of="2024-03-31T00:00:00Z")
    paths=write_research_outputs(data,report,Path("audit_history"))
    print(json.dumps({"archive_months_requested":report["archive_months_requested"],
       "archive_months_verified":report["archive_months_verified"],
       "actual_start_utc":report["actual_start_utc"],
       "actual_end_utc":report["actual_end_utc"],"bars":report["bars"],
       "sha256":report["dataset_sha256"],"quality":report["quality"],
       "data_integrity":report["data_integrity"],"backtest_ready":report["backtest_ready"],
       "audit_path":paths["report"]},indent=2))
