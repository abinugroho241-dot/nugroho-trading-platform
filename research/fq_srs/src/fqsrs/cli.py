"""Command-line entry points for FQ-SRS."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from .data import load_bid_ask, resample_bid_ask, write_manifest
from .backtest import run_ema_crossover

def main():
    parser = argparse.ArgumentParser(prog="fqsrs")
    sub = parser.add_subparsers(dest="command", required=True)
    audit = sub.add_parser("audit-data")
    audit.add_argument("--bid", required=True)
    audit.add_argument("--ask", required=True)
    audit.add_argument("--report", default="data-audit.json")
    bt = sub.add_parser("backtest")
    bt.add_argument("--bid", required=True)
    bt.add_argument("--ask", required=True)
    bt.add_argument("--timeframe", choices=["M1", "M5"], default="M1")
    bt.add_argument("--fast", type=int, default=12)
    bt.add_argument("--slow", type=int, default=26)
    bt.add_argument("--slippage", type=float, default=0.0)
    bt.add_argument("--commission-per-side", type=float, default=0.0)
    bt.add_argument("--output", default="trades.csv")
    args = parser.parse_args()
    data, report = load_bid_ask(args.bid, args.ask)
    if args.command == "audit-data":
        write_manifest(report, args.report)
        print(json.dumps(report, indent=2))
        return
    if args.timeframe == "M5":
        data = resample_bid_ask(data)
    trades, metrics = run_ema_crossover(data, fast=args.fast, slow=args.slow,
        slippage=args.slippage, commission_per_side=args.commission_per_side)
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    trades.to_csv(args.output, index=False)
    result = {"data_audit": report, "timeframe": args.timeframe, "metrics": metrics, "trade_file": args.output}
    print(json.dumps(result, indent=2, default=str))

if __name__ == "__main__":
    main()
