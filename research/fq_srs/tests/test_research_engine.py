import numpy as np
import pandas as pd
import pytest
from fqsrs.data import load_bid_ask, resample_bid_ask
from fqsrs.backtest import chronological_split, run_ema_crossover
from fqsrs.metrics import benjamini_hochberg, performance_metrics

def _make_prices(n=300):
    ts = pd.date_range("2024-01-01", periods=n, freq="min", tz="UTC")
    base = 2000 + np.sin(np.arange(n)/8)*2 + np.arange(n)*0.01
    def side(offset):
        close = base + offset
        return pd.DataFrame({"timestamp": ts.map(lambda value: int(value.timestamp() * 1000)), "open": close, "high": close+0.3, "low": close-0.3, "close": close})
    return side(-0.1), side(0.1)

def test_load_bid_ask_and_resample(tmp_path):
    bid, ask = _make_prices(10)
    bp, ap = tmp_path/"bid.csv", tmp_path/"ask.csv"
    bid.to_csv(bp, index=False); ask.to_csv(ap, index=False)
    merged, report = load_bid_ask(bp, ap)
    assert report["matched_rows"] == 10
    assert len(resample_bid_ask(merged)) == 2

def test_backtest_returns_trades_or_empty_metrics():
    bid, ask = _make_prices(300)
    frame = bid.rename(columns={c:f"{c}_bid" for c in ["open","high","low","close"]}).merge(
        ask.rename(columns={c:f"{c}_ask" for c in ["open","high","low","close"]}), on="timestamp")
    frame["timestamp"] = pd.to_datetime(frame.timestamp, unit="ms", utc=True)
    trades, metrics = run_ema_crossover(frame, fast=4, slow=10, atr_period=5)
    assert isinstance(trades, pd.DataFrame)
    assert "trades" in metrics

def test_bh_and_metrics():
    assert benjamini_hochberg([0.001, 0.02, 0.2], 0.05) == [True, True, False]
    m = performance_metrics(pd.DataFrame({"net_pnl":[2.0,-1.0,3.0]}))
    assert m["trades"] == 3 and m["expectancy"] > 0 and m["profit_factor"] == 5.0

def test_chronological_split():
    a,b,c = chronological_split(pd.DataFrame({"x":range(100)}))
    assert (len(a),len(b),len(c)) == (60,20,20)

def test_reject_seconds_timestamp(tmp_path):
    bid, ask = _make_prices(3)
    bid["timestamp"] //= 1000
    bp, ap = tmp_path/"bid.csv", tmp_path/"ask.csv"
    bid.to_csv(bp,index=False); ask.to_csv(ap,index=False)
    with pytest.raises(ValueError):
        load_bid_ask(bp,ap)
