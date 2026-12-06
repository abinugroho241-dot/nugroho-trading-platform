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
