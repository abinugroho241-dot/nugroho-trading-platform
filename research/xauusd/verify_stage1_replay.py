"""Verify deterministic Stage 1 trade-ledger replay against the pinned V4 artifact."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import pandas as pd

REFERENCE = {
    "M1_original_TP0.75": (272, "676da61d6358adbddcdd99edd562bd7b543759220c94b8ab595e8e21b984df3e"),
    "M1_original_TP1.0": (278, "a7849bdfebc17d2228c8032e1cf737485b7c6d0da7ae7d6d5617d7747749b8e9"),
    "M5_original_TP0.75": (279, "d0b2462214f400041450df0407691cb81c51af92965dfa27f6759ff665e170d6"),
    "M5_original_TP1.0": (302, "2fe4d867a4c9568d14ce245e25773129944674e216120f39d9e55903e79b4b2e"),
    "M15_original_TP0.75": (271, "1ee2cbbb38862f769bae11221f6a948bcfe15771df18c28023d54a18b05e9805"),
    "M15_original_TP1.0": (273, "0e741c3587862f849023427fa3af358924c066a102f8c9fe8e54f321b531d64c"),
}


def verify(input_dir: Path, output: Path, source: Path | None = None) -> dict:
    metrics_path = input_dir / "metrics.csv"
    metrics = pd.read_csv(metrics_path).set_index("strategy")
    checks = []
    failures = []
    source_blob_sha = None
    if source is not None:
        source_bytes = source.read_bytes()
        source_blob_sha = hashlib.sha1(f"blob {len(source_bytes)}\0".encode() + source_bytes).hexdigest()
        if source_blob_sha != "6eca820590227733b43a34a575e8f738ae3baf1e":
            failures.append("pinned Stage 1 source blob SHA mismatch")
    for strategy, (expected_trades, expected_sha) in REFERENCE.items():
        path = input_dir / f"{strategy}_trades.csv"
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        ledger = pd.read_csv(path, parse_dates=["entry", "exit"])
        if strategy not in metrics.index:
            failures.append(f"missing metrics row: {strategy}")
            continue
        row = metrics.loc[strategy]
        active_months = int(ledger.entry.dt.strftime("%Y-%m").nunique())
        record = {
            "strategy": strategy,
            "trade_count": int(len(ledger)),
            "expected_trade_count": expected_trades,
            "trade_ledger_sha256": digest,
            "expected_ledger_sha256": expected_sha,
            "first_entry_utc": ledger.entry.min().isoformat(),
            "last_entry_utc": ledger.entry.max().isoformat(),
            "active_years": sorted(int(y) for y in ledger.entry.dt.year.unique()),
            "active_months": active_months,
            "reported_entries_per_month_over_240_months": float(row.monthly_entries),
            "entries_per_active_month": float(len(ledger) / active_months),
            "ending_equity_usd": float(ledger.equity.iloc[-1]),
            "net_usd": float(row.net),
            "win_rate": float(row.win_rate),
            "profit_factor": float(row.pf),
            "max_drawdown": float(row.max_dd),
        }
        checks.append(record)
        if len(ledger) != expected_trades:
            failures.append(f"trade count mismatch: {strategy}")
        if digest != expected_sha:
            failures.append(f"ledger SHA-256 mismatch: {strategy}")
        if not set(record["active_years"]).issubset({2006, 2007}):
            failures.append(f"unexpected trade years: {strategy}")
        if abs(float(row.monthly_entries) - expected_trades / 240) > 1e-10:
            failures.append(f"reported monthly denominator changed: {strategy}")
    result = {
        "status": "PASS" if not failures else "FAIL",
        "reference_artifact": "xauusd-global-audit-v4, run 47613662781, artifact 15973452478",
        "reference_artifact_zip_sha256": "db371953aa5402bc935e26dd1242f54e848f1df745b54b39cb07e2cb8e013e51",
        "stage1_source_commit": "0807e1e0a00db62360c29634042c23da399dc1f6",
        "stage1_source_blob_sha": source_blob_sha,
        "expected_stage1_source_blob_sha": "6eca820590227733b43a34a575e8f738ae3baf1e",
        "ledger_hash_and_rowcount_match": not failures,
        "historical_activity_finding": (
            "All six original-direction ledgers stop by 2007; the pinned Stage 1 source breaks when integer minimum size falls below one ounce."
        ),
        "frequency_denominator_finding": (
            "The Stage 1 metric divides trades by 240 calendar months despite only 14–22 active months; both rates are reported below."
        ),
        "checks": checks,
        "failures": failures,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2) + "\n")
    if failures:
        raise SystemExit("Stage 1 replay verification failed: " + "; ".join(failures))
    print(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", type=Path, default=Path("/tmp/sweep"))
    parser.add_argument("--output", type=Path, default=Path("/tmp/global_audit_v4/stage1_replay_verification.json"))
    parser.add_argument("--source", type=Path, default=None, help="pinned Stage 1 source file from the workflow")
    args = parser.parse_args()
    verify(args.input_dir, args.output, args.source)
