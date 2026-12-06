import unittest
import pandas as pd
from trading_lab.strategies import generate_targets, STRATEGIES
from trading_lab.backtest import run_backtest

class StrategyTests(unittest.TestCase):
    def setUp(self):
        self.bars = pd.DataFrame({"timestamp": pd.date_range("2024-01-01", periods=60, tz="UTC"),
                                  "open": range(100, 160), "close": range(101, 161)})

    def test_prefix_invariance(self):
        for name in STRATEGIES:
            full = generate_targets(name, self.bars)
            for n in (1, 10, 30, 59):
                pd.testing.assert_series_equal(full.iloc[:n], generate_targets(name, self.bars.iloc[:n]))

    def test_warmup(self):
        self.assertEqual(generate_targets("sma_cross", self.bars, fast=2, slow=4).iloc[:4].tolist(), [0,0,0,1])
        self.assertEqual(generate_targets("momentum", self.bars, lookback=2).iloc[:3].tolist(), [0,0,1])

    def test_short_signals_are_direction_aware(self):
        falling = self.bars.copy()
        falling["close"] = self.bars["close"].iloc[::-1].to_numpy()
        self.assertEqual(generate_targets("sma_cross", falling, fast=2, slow=4, direction="short").iloc[-1], -1)
        self.assertEqual(generate_targets("momentum", falling, lookback=2, direction="short").iloc[-1], -1)
        self.assertTrue((generate_targets("buy_and_hold", falling, direction="short") == -1).all())
        with self.assertRaises(ValueError):
            generate_targets("momentum", falling, direction="sideways")

    def test_integration(self):
        for name in STRATEGIES:
            result = run_backtest(self.bars, generate_targets(name, self.bars))
            self.assertEqual(len(result["equity"]), len(self.bars))
            self.assertEqual(result["equity"].iloc[0], 10000)

    def test_invalid(self):
        with self.assertRaises(ValueError):
            generate_targets("unknown", self.bars)
        with self.assertRaises(ValueError):
            generate_targets("sma_cross", self.bars, fast=5, slow=2)
