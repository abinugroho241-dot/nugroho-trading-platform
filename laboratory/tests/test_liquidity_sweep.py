import unittest
import pandas as pd
from trading_lab.liquidity_sweep import signals, levels

class LiquiditySweepTests(unittest.TestCase):
    def test_prefix_invariance(self):
        idx=pd.date_range("2024-03-29",periods=1800,freq="5min",tz="UTC")
        close=pd.Series([2000+i*.01+(i%19)*.1 for i in range(len(idx))],index=idx)
        bars=pd.DataFrame({"close":close,"high":close+.3,"low":close-.3})
        for variant in "ABCDE":
            with self.subTest(variant=variant):
                full=signals(bars,variant)
                for cut in (777,1300):
                    pd.testing.assert_frame_equal(full.iloc[:cut],signals(bars.iloc[:cut],variant))
    def test_previous_day_excludes_current(self):
        idx=pd.date_range("2024-01-01",periods=300,freq="5min",tz="UTC")
        bars=pd.DataFrame({"high":range(300),"low":range(300)},index=idx)
        lv=levels(bars,"A")
        self.assertEqual(lv.high.iloc[288],287)
        self.assertEqual(lv.low.iloc[299],0)
