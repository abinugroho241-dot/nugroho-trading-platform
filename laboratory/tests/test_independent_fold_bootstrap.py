import unittest
import pandas as pd
from trading_lab.pipeline import research

class IndependentFoldBootstrapTests(unittest.TestCase):
    def test_each_fold_bootstraps_only_its_own_returns(self):
        bars=pd.DataFrame({"timestamp":pd.date_range("2024-01-01",periods=30,tz="UTC"),
                           "open":range(100,130),"close":range(101,131)})
        report=research(bars,{"buy_and_hold":{}},train_size=10,test_size=5,simulations=25,block_size=2)["reports"][0]
        self.assertEqual(len(report["bootstrap_by_fold"]),4)
        self.assertEqual([x["horizon"] for x in report["bootstrap_by_fold"]],[5,5,5,5])
        self.assertEqual(report["bootstrap_scope"],"independent_fold_simulations_not_concatenated")
        self.assertEqual(len(report["tail_risk_by_fold"]),4)
        self.assertEqual([x["block_size"] for x in report["bootstrap_by_fold"]], [2]*4)
