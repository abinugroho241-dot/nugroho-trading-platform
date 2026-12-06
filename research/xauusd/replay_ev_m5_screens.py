#!/usr/bin/env python3
"""Reproduce transparent M5 breakout and RSI screens from EV XAUUSD bid/ask bars.

Inputs are annual EV Trading Labs JSON.GZ files named YYYY.json.gz. Data are
not bundled; see the source and attribution note in EV_M5_BREAKOUT_CHECKPOINT.md.
This script intentionally labels full-sample results exploratory: the tested
period has already been inspected and cannot serve as a pristine holdout.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

YEARS = range(2006, 2026)
REQUIRED = ("ts", "o", "h", "l", "c", "ao", "ah", "al", "ac", "v")
SLIPPAGE = 0.05  # USD per ounce, each side; assumed, not broker-observed.
RISK_FRACTION = 0.01
MAX_HOLD_BARS = 12


def load_data(data_dir: Path) -> tuple[pd.DataFrame, dict]:
    frames = []
    manifest = {"source": "EV Trading Labs XAUUSD M5", "years": [], "checks": {}}
    for year in YEARS:
        path = data_dir / f"{year}.json.gz"
        if not path.is_file():
            raise FileNotFoundError(path)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        with gzip.open(path, "rt", encoding="utf-8") as stream:
            rows = json.load(stream)
        frame = pd.DataFrame.from_records(rows, columns=REQUIRED)
        if frame.empty or frame[list(REQUIRED)].isna().any().any():
            raise ValueError(f"{year}: empty data or missing required values")
        frame["timestamp"] = pd.to_datetime(frame.ts, unit="s", utc=True)
        bid_ok = ((frame.h >= frame[["o", "c", "l"]].max(axis=1)) &
                  (frame.l <= frame[["o", "c", "h"]].min(axis=1)))
        ask_ok = ((frame.ah >= frame[["ao", "ac", "al"]].max(axis=1)) &
                  (frame.al <= frame[["ao", "ac", "ah"]].min(axis=1)))
        ask_ge_bid = all((frame[a] >= frame[b]).all() for a, b in
                         (("ao", "o"), ("ah", "h"), ("al", "l"), ("ac", "c")))
        spreads = frame.ao - frame.o
        annual = {
            "year": year, "rows": len(frame), "compressed_sha256": digest,
            "first_utc": frame.timestamp.iloc[0].isoformat(),
            "last_utc": frame.timestamp.iloc[-1].isoformat(),
            "strictly_increasing": bool(frame.timestamp.is_monotonic_increasing and
                                          not frame.timestamp.duplicated().any()),
            "invalid_bid_ohlc_rows": int((~bid_ok).sum()),
            "invalid_ask_ohlc_rows": int((~ask_ok).sum()),
            "ask_below_bid_field_rows": int((~(frame.ao >= frame.o) |
                ~(frame.ah >= frame.h) | ~(frame.al >= frame.l) |
                ~(frame.ac >= frame.c)).sum()),
            "nonpositive_open_spread_rows": int((spreads <= 0).sum()),
            "median_open_spread_usd": float(spreads.median()),
            "p90_open_spread_usd": float(spreads.quantile(.9)),
            "ask_fields_ge_bid_fields": bool(ask_ge_bid),
        }
        manifest["years"].append(annual)
        frames.append(frame)
    data = pd.concat(frames, ignore_index=True).sort_values("timestamp", kind="stable")
    gaps = data.timestamp.diff().dt.total_seconds().dropna()
    manifest["checks"] = {
        "year_count": len(manifest["years"]),
        "row_count": int(len(data)),
        "duplicate_timestamps": int(data.timestamp.duplicated().sum()),
        "globally_strictly_increasing": bool(data.timestamp.is_monotonic_increasing and
                                                not data.timestamp.duplicated().any()),
        "cross_year_boundary_rows": int(sum(
            data.timestamp.iloc[i].year != data.timestamp.iloc[i - 1].year
            for i in range(1, len(data)))),
        "nonpositive_open_spread_rows": int((data.ao <= data.o).sum()),
        "positive_open_spread_fraction": float((data.ao > data.o).mean()),
        "gap_over_5m_count": int((gaps > 300).sum()),
        "largest_gap_seconds": int(gaps.max()),
        "coverage_start": data.timestamp.iloc[0].isoformat(),
        "coverage_end": data.timestamp.iloc[-1].isoformat(),
        "calendar_completeness": "not assessed; gaps include market closures",
    }
    return data.reset_index(drop=True), manifest


def indicators(data: pd.DataFrame) -> pd.DataFrame:
    bid_mid_close = (data.c + data.ac) / 2.0
    mid_high = (data.h + data.ah) / 2.0
    mid_low = (data.l + data.al) / 2.0
    previous_close = bid_mid_close.shift(1)
    tr = pd.concat([mid_high - mid_low, (mid_high - previous_close).abs(),
                    (mid_low - previous_close).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    delta = bid_mid_close.diff()
    gains = delta.clip(lower=0).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    losses = (-delta.clip(upper=0)).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    rs = gains / losses.replace(0, np.nan)
    rsi = 100 - 100 / (1 + rs)
    rsi = rsi.mask((losses == 0) & (gains > 0), 100)
    rsi = rsi.mask((losses == 0) & (gains == 0), 50)
    return pd.DataFrame({
        "mid_close": bid_mid_close, "mid_high": mid_high, "mid_low": mid_low,
        "atr14": atr, "rsi14": rsi,
        "ema20": bid_mid_close.ewm(span=20, adjust=False, min_periods=20).mean(),
        "ema50": bid_mid_close.ewm(span=50, adjust=False, min_periods=50).mean(),
    })


def hac_sharpe(daily_returns: np.ndarray, lags: int = 20) -> float | None:
    x = daily_returns.astype(float)
    if len(x) < 3 or not np.isfinite(x).all():
        return None
    z = x - x.mean()
    gamma0 = float(np.dot(z, z) / len(z))
    long_run = gamma0
    for lag in range(1, min(lags, len(z) - 1) + 1):
        gamma = float(np.dot(z[lag:], z[:-lag]) / len(z))
        long_run += 2 * (1 - lag / (lags + 1)) * gamma
    if long_run <= 0:
        return None
    return float(x.mean() / math.sqrt(long_run) * math.sqrt(252))


def simulate(data: pd.DataFrame, ind: pd.DataFrame, signal: np.ndarray,
             family: str, config: dict, keep_ledger: bool = False
             ) -> tuple[dict, list[dict], pd.DataFrame]:
    ts = data.timestamp.astype("int64").to_numpy() // 1_000_000_000
    o, h, l, c = (data[k].to_numpy(dtype=float) for k in ("o", "h", "l", "c"))
    ao, ah, al, ac = (data[k].to_numpy(dtype=float) for k in ("ao", "ah", "al", "ac"))
    atr = ind.atr14.to_numpy(dtype=float)
    mid = ind.mid_close.to_numpy(dtype=float)
    n = len(data)
    equity = 100.0
    closed_peak = equity
    intratrade_peak = equity
    closed_dd = 0.0
    intratrade_dd = 0.0
    last_exit = -1
    ledger: list[dict] = []
    trade_count = buy_count = sell_count = wins_count = 0
    gross_profit = gross_loss = sum_r = net_total = 0.0
    daily_pnl: dict[pd.Timestamp, float] = {}
    for sidx in np.flatnonzero(signal):
        entry_idx = int(sidx) + 1
        if entry_idx >= n or entry_idx <= last_exit or not np.isfinite(atr[sidx]):
            continue
        side = int(signal[sidx])
        stop_distance = float(atr[sidx] * config["stop_atr"])
        if not np.isfinite(stop_distance) or stop_distance <= 0:
            continue
        if side == 1:
            entry = float(ao[entry_idx] + SLIPPAGE)
            entry_spread = float(ao[entry_idx] - o[entry_idx])
        else:
            entry = float(o[entry_idx] - SLIPPAGE)
            entry_spread = float(ao[entry_idx] - o[entry_idx])
        # Planned one-percent risk includes the observed spread and round-trip slippage.
        risk_per_oz = stop_distance + max(entry_spread, 0.0) + 2 * SLIPPAGE
        units = equity * RISK_FRACTION / risk_per_oz
        if not np.isfinite(units) or units <= 0:
            continue
        mid_entry = float((o[entry_idx] + ao[entry_idx]) / 2.0)
        stop = float(mid_entry - side * stop_distance)
        target = float(mid_entry + side * stop_distance * config["rr"])
        final_idx = min(n - 1, entry_idx + MAX_HOLD_BARS - 1)
        exit_idx = final_idx
        exit_reason = "time"
        exit_base = float(c[final_idx] if side == 1 else ac[final_idx])
        for k in range(entry_idx, final_idx + 1):
            # Record the worst plausible within-bar path before resolving a
            # same-bar stop/target collision (OHLC cannot reveal event order).
            if side == 1:
                favorable = equity + (float(h[k]) - entry) * units
                adverse = equity + (float(l[k]) - entry) * units
            else:
                favorable = equity + (entry - float(al[k])) * units
                adverse = equity + (entry - float(ah[k])) * units
            intratrade_peak = max(intratrade_peak, favorable)
            if intratrade_peak > 0:
                intratrade_dd = max(intratrade_dd,
                                    (intratrade_peak - adverse) / intratrade_peak)
            if side == 1:
                stop_hit = l[k] <= stop
                target_hit = h[k] >= target
                if stop_hit:
                    exit_idx = k
                    exit_reason = "stop"
                    exit_base = min(float(stop), float(o[k]))
                    break
                if target_hit:
                    exit_idx = k
                    exit_reason = "target"
                    exit_base = float(target)
                    break
            else:
                stop_hit = ah[k] >= stop
                target_hit = al[k] <= target
                if stop_hit:
                    exit_idx = k
                    exit_reason = "stop"
                    exit_base = max(float(stop), float(ao[k]))
                    break
                if target_hit:
                    exit_idx = k
                    exit_reason = "target"
                    exit_base = float(target)
                    break
        exit_price = exit_base - SLIPPAGE if side == 1 else exit_base + SLIPPAGE
        pnl = side * (exit_price - entry) * units
        before = equity
        equity = before + pnl
        closed_peak = max(closed_peak, equity)
        intratrade_peak = max(intratrade_peak, equity)
        if closed_peak > 0:
            closed_dd = max(closed_dd, (closed_peak - equity) / closed_peak)
        if intratrade_peak > 0:
            intratrade_dd = max(intratrade_dd,
                                (intratrade_peak - equity) / intratrade_peak)
        entry_time = pd.Timestamp(ts[entry_idx], unit="s", tz="UTC")
        exit_time = pd.Timestamp(ts[exit_idx], unit="s", tz="UTC")
        daily_pnl[exit_time.normalize()] = daily_pnl.get(exit_time.normalize(), 0.0) + pnl
        trade_count += 1
        buy_count += int(side == 1)
        sell_count += int(side == -1)
        wins_count += int(pnl > 0)
        gross_profit += max(pnl, 0.0)
        gross_loss += max(-pnl, 0.0)
        sum_r += pnl / max(units * risk_per_oz, 1e-12)
        net_total += pnl
        if keep_ledger:
            ledger.append({
                "family": family, "configuration": config["name"],
                "entry_time_utc": entry_time.isoformat(), "exit_time_utc": exit_time.isoformat(),
                "side": "BUY" if side == 1 else "SELL", "entry_price": entry,
                "exit_price": exit_price, "units_theoretical_oz": units,
                "stop_distance": stop_distance, "rr": config["rr"],
                "planned_risk_usd": before * RISK_FRACTION, "pnl_usd": pnl,
                "r_multiple_net": pnl / max(units * risk_per_oz, 1e-12),
                "exit_reason": exit_reason, "equity_after": equity,
            })
        last_exit = exit_idx
        if equity <= 0:
            break
    if trade_count == 0:
        metrics = {"family": family, **config, "trades": 0, "net_profit_usd": 0.0,
                   "win_rate": None, "profit_factor": None, "expectancy_r": None,
                   "max_drawdown_closed": 0.0, "max_drawdown_intratrade": 0.0,
                   "trades_per_month": 0.0, "hac_sharpe_annualized": None,
                   "final_equity_usd": equity}
        return metrics, ledger, pd.DataFrame()
    trading_days = pd.DatetimeIndex(data.timestamp.dt.normalize().unique()).sort_values()
    daily = pd.Series(daily_pnl, dtype=float).reindex(trading_days, fill_value=0.0)
    equity_series = 100.0 + daily.cumsum()
    previous = equity_series.shift(1, fill_value=100.0)
    daily_returns = (daily / previous.replace(0, np.nan)).replace([np.inf, -np.inf], np.nan).fillna(0.0)
    downside = np.minimum(daily_returns.to_numpy(dtype=float), 0.0)
    sortino = None
    downside_dev = float(np.sqrt(np.mean(np.square(downside)))) if len(downside) else 0.0
    if downside_dev > 0:
        sortino = float(daily_returns.mean() / downside_dev * math.sqrt(252))
    years = (data.timestamp.iloc[-1] - data.timestamp.iloc[0]).total_seconds() / (365.25 * 86400)
    cagr = (equity / 100.0) ** (1 / years) - 1 if equity > 0 and years > 0 else None
    metrics = {
        "family": family, **config, "trades": trade_count,
        "buy_trades": buy_count, "sell_trades": sell_count,
        "win_rate": float(wins_count / trade_count),
        "profit_factor": float(gross_profit / gross_loss) if gross_loss > 0 else None,
        "expectancy_r": float(sum_r / trade_count),
        "net_profit_usd": float(net_total), "final_equity_usd": float(equity),
        "cagr": float(cagr) if cagr is not None else None,
        "max_drawdown_closed": float(closed_dd),
        "max_drawdown_intratrade": float(intratrade_dd),
        "trades_per_month": float(trade_count / (years * 12)),
        "hac_sharpe_annualized": hac_sharpe(daily_returns.to_numpy()),
        "sortino_annualized": sortino,
        "sample_mean_open_spread_usd": float((data.ao - data.o).mean()),
        "costs": "bid/ask OHLC plus assumed USD 0.05/side slippage; commission/swap omitted",
        "sizing": "theoretical fractional ounces; planned risk includes entry spread and round-trip slippage; no broker lot/margin cap",
        "sample": "full 2006-2025 exploratory screen; no untouched holdout",
    }
    return metrics, ledger, pd.DataFrame({"date_utc": trading_days,
        "daily_pnl_usd": daily.to_numpy(), "daily_return": daily_returns.to_numpy(),
        "equity_usd": equity_series.to_numpy()})


def run(data_dir: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    data, manifest = load_data(data_dir)
    ind = indicators(data)
    signals: list[tuple[str, dict, np.ndarray]] = []
    high_prev = ind.mid_high.shift(1)
    low_prev = ind.mid_low.shift(1)
    for lookback in (12, 24):
        upper = high_prev.rolling(lookback, min_periods=lookback).max()
        lower = low_prev.rolling(lookback, min_periods=lookback).min()
        raw_buy = ind.mid_close > upper
        raw_sell = ind.mid_close < lower
        for ema_filter in (0, 1):
            buy = raw_buy & ((ind.ema20 > ind.ema50) if ema_filter else True)
            sell = raw_sell & ((ind.ema20 < ind.ema50) if ema_filter else True)
            sig = np.where(buy & ~sell, 1, np.where(sell & ~buy, -1, 0))
            for stop_atr in (1.0, 1.5):
                for rr in (1.5, 2.0):
                    cfg = {"name": f"LB{lookback}_EMA{ema_filter}_SL{stop_atr}_RR{rr}",
                           "lookback": lookback, "ema_filter": ema_filter,
                           "stop_atr": stop_atr, "rr": rr}
                    signals.append(("breakout", cfg, sig))
    rsi = ind.rsi14
    for low, high in ((20, 80), (30, 70)):
        buy = (rsi.shift(1) <= low) & (rsi > low)
        sell = (rsi.shift(1) >= high) & (rsi < high)
        sig = np.where(buy & ~sell, 1, np.where(sell & ~buy, -1, 0))
        for stop_atr in (1.5, 2.5):
            for rr in (1.5, 2.0):
                cfg = {"name": f"RSI14_cross{low}_{stop_atr}_RR{rr}",
                       "rsi_low": low, "rsi_high": high,
                       "stop_atr": stop_atr, "rr": rr}
                signals.append(("rsi_mean_reversion", cfg, sig))
    metrics_rows, daily_rows, strategies = [], [], []
    for family, cfg, sig in signals:
        metrics, ledger, daily = simulate(data, ind, sig, family, cfg)
        metrics_rows.append(metrics)
        strategies.append((family, cfg, sig))
        if not daily.empty:
            daily.insert(0, "configuration", cfg["name"])
            daily_rows.append(daily)
    results = pd.DataFrame(metrics_rows)
    results.to_csv(output_dir / "metrics.csv", index=False)
    eligible = results.dropna(subset=["profit_factor"])
    top = eligible.sort_values(["profit_factor", "expectancy_r"], ascending=False).iloc[0]
    selected = next((x for x in strategies if x[1]["name"] == top["name"]), None)
    if selected:
        fam, cfg, sig = selected
        _, ledger, _ = simulate(data, ind, sig, fam, cfg, keep_ledger=True)
        pd.DataFrame(ledger).to_csv(output_dir / "top_failing_candidate_trades.csv.gz",
                                    index=False, compression="gzip")
    if daily_rows:
        daily = pd.concat(daily_rows, ignore_index=True)
        daily.to_csv(output_dir / "daily_equity.csv.gz", index=False, compression="gzip")
        daily["year"] = pd.to_datetime(daily.date_utc, utc=True).dt.year
        annual = daily.groupby(["configuration", "year"], as_index=False).agg(
            pnl_usd=("daily_pnl_usd", "sum"), ending_equity_usd=("equity_usd", "last"))
        annual.to_csv(output_dir / "annual.csv", index=False)
        daily["month"] = pd.to_datetime(daily.date_utc, utc=True).dt.strftime("%Y-%m")
        monthly = daily.groupby(["configuration", "month"], as_index=False).agg(
            pnl_usd=("daily_pnl_usd", "sum"), ending_equity_usd=("equity_usd", "last"))
        monthly.to_csv(output_dir / "monthly.csv", index=False)
    manifest["source_license_note"] = "Provider states free use with attribution to EV Trading Labs; verify current terms before redistribution. Source data are not bundled."
    (output_dir / "data_quality.json").write_text(json.dumps(manifest, indent=2))
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        daily = pd.concat(daily_rows, ignore_index=True)
        selected = daily[daily.configuration == top["name"]]
        fig, axes = plt.subplots(2, 1, figsize=(12, 7), sharex=True)
        axes[0].plot(pd.to_datetime(selected.date_utc, utc=True), selected.equity_usd)
        axes[0].set_title(f"Exploratory screen — top PF row, not qualified: {top['name']}")
        axes[0].set_ylabel("USD equity")
        peak = selected.equity_usd.cummax().clip(lower=100)
        axes[1].plot(pd.to_datetime(selected.date_utc, utc=True),
                     (selected.equity_usd / peak - 1) * 100)
        axes[1].set_ylabel("Drawdown %")
        axes[1].set_xlabel("UTC date")
        fig.tight_layout()
        fig.savefig(output_dir / "top_pf_equity_drawdown.png", dpi=150)
        plt.close(fig)
    except ImportError:
        pass
    print(results.sort_values("profit_factor", ascending=False, na_position="last").to_string(index=False))
    print("DATA_QUALITY", json.dumps(manifest["checks"], sort_keys=True))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=Path("/tmp/ev-xau-m5"))
    parser.add_argument("--output-dir", type=Path, default=Path("/tmp/ev-xau-m5-screen"))
    args = parser.parse_args()
    run(args.data_dir, args.output_dir)


if __name__ == "__main__":
    main()
