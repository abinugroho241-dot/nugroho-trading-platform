import unittest
import pandas as pd
from trading_lab.validation import walk_forward

class FinalBiasRegression(unittest.TestCase):
    def test_later_market_shock_cannot_change_completed_fold(self):
        bars=pd.DataFrame({"timestamp":pd.date_range("2020-01-01",periods=40,tz="UTC"),"open":[100+i%7 for i in range(40)],"close":[101+i%7 for i in range(40)]})
        def run(b):
            return walk_forward(b,"momentum",{"lookback":[2,4]},train_size=15,test_size=5,objective="net_profit")
        original=run(bars)
        changed=bars.copy()
        changed.loc[20:,["open","close"]]*=3
        revised=run(changed)
        a,b=original["folds"][0],revised["folds"][0]
        self.assertEqual(a["selected"],b["selected"])
        self.assertIsNotNone(a["oos"])
        pd.testing.assert_series_equal(a["oos"]["equity"],b["oos"]["equity"])
        self.assertEqual(a["oos"]["net_profit"],b["oos"]["net_profit"])
    def test_repeatability(self):
        bars=pd.DataFrame({"timestamp":pd.date_range("2020-01-01",periods=30,tz="UTC"),"open":range(100,130),"close":range(101,131)})
        args=dict(train_size=10,test_size=5,objective="net_profit")
        a=walk_forward(bars,"momentum",{"lookback":[2,4]},**args)
        b=walk_forward(bars,"momentum",{"lookback":[2,4]},**args)
        for x,y in zip(a["folds"],b["folds"]):
            self.assertEqual(x["selected"],y["selected"])
            pd.testing.assert_series_equal(x["oos"]["equity"],y["oos"]["equity"])
