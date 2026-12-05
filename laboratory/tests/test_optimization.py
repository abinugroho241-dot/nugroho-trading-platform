import unittest
import pandas as pd
from trading_lab.optimization import grid_search

class OptimizationTests(unittest.TestCase):
    def setUp(self):
        self.bars = pd.DataFrame({"timestamp": pd.date_range("2024-01-01", periods=20, tz="UTC"),
                                  "open": range(100,120), "close": range(101,121)})
    def test_rank(self):
        r = grid_search(self.bars, "momentum", {"lookback":[2,5,0]}, objective="net_profit")
        self.assertEqual(r["scope"], "in_sample_only")
        self.assertEqual(r["best"]["params"], {"lookback":2})
        self.assertEqual(r["trials"][-1]["status"], "invalid")
    def test_limit(self):
        with self.assertRaises(ValueError):
            grid_search(self.bars, "momentum", {"lookback":[1,2]}, max_trials=1)
    def test_undefined(self):
        r = grid_search(self.bars, "momentum", {"lookback":[100]})
        self.assertIsNone(r["best"])
    def test_minimize_drawdown(self):
        bars = self.bars.copy()
        bars.loc[10:, "open"] = 80.0
        bars.loc[10:, "close"] = 80.0
        r = grid_search(bars, "momentum", {"lookback":[2,100]}, objective="max_drawdown")
        self.assertEqual(r["best"]["params"], {"lookback":100})
