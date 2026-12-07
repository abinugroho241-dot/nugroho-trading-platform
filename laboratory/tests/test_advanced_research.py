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
        self.assertEqual(r["parameter_stability"]["folds"],4)
        for f in r["folds"]:
            self.assertLess(f["train_end"],f["test_start"])
            self.assertEqual(len(f["equity"]),5)
        json.dumps(r,allow_nan=False)
    def test_selection_no_future(self):
        b=self.bars.copy()
        b.loc[10:,["open","high","low","close"]]*=2
        self.assertEqual(self.run_case(b)["folds"][0]["params"],self.run_case(self.bars)["folds"][0]["params"])
    def test_short(self):
        falling=self.bars.copy()
        for column in ("open", "high", "low", "close"):
            falling[column]=self.bars[column].iloc[::-1].to_numpy()
        r=self.run_case(falling,"short")
        self.assertTrue(r["folds"])
        self.assertTrue(all(f["open_side"]==-1 for f in r["folds"]))
        self.assertFalse(any("Short direction inverts" in x for x in r["limitations"]))
    def test_end_to_end_higher_timeframe_confirmation(self):
        higher=self.bars.iloc[::5].copy().reset_index(drop=True)
        r=advanced_research(self.bars,"momentum",{"lookback":[2]},train_size=10,test_size=5,
            confirmation_bars=higher,confirmation_strategy="momentum",
            confirmation_params={"lookback":1},confirmation_direction="short",
            confirmation_max_age_minutes=5*24*60)
        self.assertIsNotNone(r["confirmation"])
        self.assertTrue(all(not fold["trades"] for fold in r["folds"]))
