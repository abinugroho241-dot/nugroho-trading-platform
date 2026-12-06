import unittest
import pandas as pd
from trading_lab.validation import walk_forward

class ValidationTests(unittest.TestCase):
    def setUp(self):
        self.bars = pd.DataFrame({"timestamp": pd.date_range("2024-01-01", periods=31, tz="UTC"),
                                  "open": range(100,131), "close": range(101,132)})
    def run_folds(self, bars):
        return walk_forward(bars, "momentum", {"lookback":[2,4]}, train_size=10,
                            test_size=5, objective="net_profit")
    def test_separation(self):
        r = self.run_folds(self.bars)
        self.assertEqual(len(r["folds"]), 4)
        self.assertEqual(r["unused_tail_bars"], 1)
        self.assertEqual(r["parameter_stability"]["folds"],4)
        for f in r["folds"]:
            self.assertLess(f["train_end"], f["test_start"])
            self.assertEqual(len(f["oos"]["equity"]), 5)
        for a,b in zip(r["folds"], r["folds"][1:]):
            self.assertLess(a["test_end"], b["test_start"])
    def test_future_does_not_select(self):
        changed = self.bars.copy()
        changed.loc[10:, "close"] *= 2
        self.assertEqual(self.run_folds(self.bars)["folds"][0]["selected"],
                         self.run_folds(changed)["folds"][0]["selected"])
    def test_insufficient(self):
        with self.assertRaises(ValueError):
            self.run_folds(self.bars.iloc[:12])
