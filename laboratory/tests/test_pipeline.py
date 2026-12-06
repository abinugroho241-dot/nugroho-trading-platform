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
            self.assertEqual(report["parameter_stability"]["folds"],4)
            self.assertEqual(len(report["bootstrap_by_fold"]),4)
            self.assertIn("closed_trades", report["folds"][0]["metrics"])
            self.assertTrue(all(x["horizon"]==5 for x in report["bootstrap_by_fold"]))
            self.assertEqual(report["bootstrap_scope"],"independent_fold_simulations_not_concatenated")
        self.assertEqual(r["ranking"][0]["rank"],1)
        self.assertEqual(r["baseline_comparison"]["status"],"ok")
        self.assertIsNone(r["ablation"])
        json.dumps(r,allow_nan=False)

    def test_paired_ablation(self):
        seen=[]
        def control(prefix):
            seen.append(len(prefix))
            return pd.Series(1,index=prefix.index,dtype=int)
        def variant(prefix):
            seen.append(len(prefix))
            return (prefix.close > prefix.close.shift(2)).astype(int)
        r=research(self.bars,{"momentum":{"lookback":[2]},"buy_and_hold":{}},
                   train_size=10,test_size=5,simulations=20,
                   ablation_variants={"control":control,"feature_enabled":variant},
                   ablation_baseline="control")
        self.assertEqual(r["ablation"]["scope"],"paired_walk_forward_oos_ablation")
        self.assertEqual(len(r["ablation"]["comparisons"]["feature_enabled"]["folds"]),4)
        self.assertEqual(seen,[15,15,20,20,25,25,30,30])
        json.dumps(r,allow_nan=False)
    def test_invalid_grid(self):
        r=research(self.bars,{"momentum":{"lookback":[0]}},train_size=10,test_size=5)
        self.assertFalse(r["reports"][0]["complete"])
        self.assertEqual(r["reports"][0]["bootstrap_by_fold"],[])
    def test_empty(self):
        with self.assertRaises(ValueError):
            research(self.bars,{},train_size=10,test_size=5)

    def test_terminal_holdout_is_excluded_from_selection(self):
        opts = dict(train_size=10, test_size=5, simulations=10, holdout_size=5)
        candidates = {"momentum": {"lookback": [2, 3]}, "buy_and_hold": {}}
        original = research(self.bars, candidates, **opts)
        changed = self.bars.copy()
        changed.loc[29, "close"] *= 2
        altered = research(changed, candidates, **opts)
        for key in ("reports", "ranking", "baseline_comparison"):
            self.assertEqual(original[key], altered[key])
        before, after = (r["terminal_holdout"] for r in (original, altered))
        self.assertEqual(before["status"], "evaluated")
        self.assertLess(before["fit_end"], before["start"])
        self.assertEqual(before["params"], after["params"])
        self.assertEqual(before["strategy"], after["strategy"])
        self.assertNotEqual(before["metrics"]["net_profit"], after["metrics"]["net_profit"])

    def test_holdout_boundary_duplicate(self):
        bars = self.bars.copy()
        bars.loc[25, "timestamp"] = bars.loc[24, "timestamp"]
        with self.assertRaisesRegex(ValueError, "chronology"):
            research(bars, {"buy_and_hold": {}}, train_size=10, test_size=5, holdout_size=5)
