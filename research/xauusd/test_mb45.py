import unittest
import pandas as pd
from mb45_signals import entry_allowed
from broker_compare_engine import lot_size,exit_bar

class TestMB45(unittest.TestCase):
    def test_hours(self):
        for h in range(24):
            t=pd.Timestamp("2024-01-02",tz="Asia/Jakarta")+pd.Timedelta(hours=h)
            self.assertEqual(entry_allowed(t),h in (9,14,15))
    def test_cent_risk(self):
        usd=250
        usc=25000
        a=lot_size(usd,5,2000,contract=1,max_lot=200)
        b=lot_size(usc/100,5,2000,contract=1,max_lot=200)
        self.assertEqual(a,b)
        self.assertLessEqual(a*5.04,1.25)
        self.assertGreater((a+.01)*5.04,1.25)
    def test_stop_priority(self):
        self.assertEqual(exit_bar(2000,2010,1990,1,1995,2007.5,.32,.04)[1],"SL")

if __name__=="__main__":unittest.main()
