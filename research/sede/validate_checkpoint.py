"""Validate that the committed SEDE checkpoint is internally consistent.

This checks report artifacts only; it does not rerun market-data research.
"""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).parent / "results"

def main():
    audit = json.loads((ROOT / "data_audit.json").read_text())
    summary = json.loads((ROOT / "summary.json").read_text())
    with (ROOT / "hypothesis_registry.csv").open(newline="") as f:
        registry = list(csv.DictReader(f))
    with (ROOT / "candidate_strategies.csv").open(newline="") as f:
        candidates = list(csv.DictReader(f))
    assert audit["valid_rows"] == 7_109_742
    assert audit["timestamp_mismatch"] == 0
    assert audit["invalid_ohlc"] == 0
    assert audit["duplicates"] == 0
    assert audit["gaps"] == 214_392
    assert audit["status"] == "WARNING"
    assert len(registry) == summary["hypotheses"] == 4_284
    assert len(candidates) == summary["shortlisted"] == 0
    assert summary["discovery_fdr"] == 0
    assert summary["discovery_eligible"] == 0
    assert summary["passed_both"] == 0
    print("SEDE checkpoint artifacts: PASS (reported results verified for internal consistency)")

if __name__ == "__main__":
    main()
