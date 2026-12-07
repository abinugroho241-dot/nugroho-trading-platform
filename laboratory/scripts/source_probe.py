"""One-month free-source audit; no exchange credentials and no trading."""
import json
from pathlib import Path
from trading_lab.binance_archive import ingest_monthly

if __name__ == "__main__":
    result = ingest_monthly("BTCUSDT", "1d", 2024, 1,
                            output_dir=Path("audit_output"),
                            as_of="2026-12-05T00:00:00Z")
    print(json.dumps({"source": result["source"], "coverage": result["coverage"],
                      "quality": result["quality"], "research_only": True}, indent=2))
