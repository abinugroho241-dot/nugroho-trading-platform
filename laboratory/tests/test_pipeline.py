import json
import unittest
import pandas as pd
from trading_lab.pipeline import research

class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.bars=pd.DataFrame({"timestamp":pd.date_range("2024-01-01",periods=30,tz="UTC"),
                                "open":range(100,130),"close":range(101,131)})
    def test_report(self):
        r=research(self.bars,{"momentum":{"lookback":[2,4]},"buy_and_hold":{}},
                   train_size=10,test_size=5,simulations=20)
        self.assertEqual(len(r["reports"]),2)
        for report in r["reports"]:
            self.assertTrue(report["complete"])
            self.assertEqual(len(report["folds"]),4)
            self.assertEqual(len(report["bootstrap_by_fold"]),4)\n            self.assertIn("closed_trades", report["folds"][0]["metrics"])
            self.assertTrue(all(x["horizon"]==5 for x in report["bootstrap_by_fold"]))
            self.assertEqual(report["bootstrap_scope"],"independent_fold_simulations_not_concatenated")
        json.dumps(r,allow_nan=False)
    def test_invalid_grid(self):
        r=research(self.bars,{"momentum":{"lookback":[0]}},train_size=10,test_size=5)
        self.assertFalse(r["reports"][0]["complete"])
        self.assertEqual(r["reports"][0]["bootstrap_by_fold"],[])
    def test_empty(self):
        with self.assertRaises(ValueError):
            research(self.bars,{},train_size=10,test_size=5)
