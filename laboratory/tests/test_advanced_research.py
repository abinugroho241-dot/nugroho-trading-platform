import unittest
import json
import pandas as pd
from trading_lab.advanced_research import advanced_research

class AdvancedResearchTests(unittest.TestCase):
    def setUp(self):
        self.bars=pd.DataFrame({"timestamp":pd.date_range("2024-01-01",periods=30,tz="UTC"),
                                "open":range(100,130),"high":range(102,132),
                                "low":range(99,129),"close":range(101,131)})
    def run_case(self,bars,direction="long"):
        return advanced_research(bars,"momentum",{"lookback":[2,4]},train_size=10,test_size=5,direction=direction)
    def test_folds(self):
        r=self.run_case(self.bars)
        self.assertEqual(len(r["folds"]),4)
        for f in r["folds"]:
            self.assertLess(f["train_end"],f["test_start"])
            self.assertEqual(len(f["equity"]),5)
        json.dumps(r,allow_nan=False)
    def test_selection_no_future(self):
        b=self.bars.copy()
        b.loc[10:,["open","high","low","close"]]*=2
        self.assertEqual(self.run_case(b)["folds"][0]["params"],self.run_case(self.bars)["folds"][0]["params"])
    def test_short(self):
        r=self.run_case(self.bars,"short")
        trades=[t for f in r["folds"] for t in f["trades"]]
        self.assertTrue(trades)
        self.assertTrue(all(t["side"]==-1 for t in trades))
