import unittest
import pandas as pd
from trading_lab.execution import simulate

class ExecutionTests(unittest.TestCase):
    def bars(self, rows):
        b=pd.DataFrame(rows,columns=["open","high","low","close"])
        b["timestamp"]=pd.date_range("2024-01-01",periods=len(b),tz="UTC")
        return b
    def run_case(self, rows, signals, **kwargs):
        return simulate(self.bars(rows),pd.Series(signals),fee_bps=0,slippage_bps=0,**kwargs)
    def test_long_stop_first(self):
        r=self.run_case([(100,100,100,100),(100,105,97,101)],[1,0])
        self.assertEqual(r["trades"][0]["reason"],"stop")
        self.assertAlmostEqual(r["net_profit"],-100)
    def test_short_take(self):
        r=self.run_case([(100,100,100,100),(100,101,95,96)],[-1,0])
        self.assertEqual(r["trades"][0]["reason"],"take")
        self.assertAlmostEqual(r["net_profit"],200)
    def test_gap(self):
        r=self.run_case([(100,100,100,100),(100,101,99,100),(90,91,89,90)],[1,1,0])
        self.assertEqual(r["trades"][0]["reason"],"stop_gap")
        self.assertAlmostEqual(r["net_profit"],-500)
    def test_last_signal_no_execution(self):
        r=self.run_case([(100,100,100,100),(100,100,100,100)],[0,1])
        self.assertEqual(r["trades"],[])
        self.assertEqual(r["open_side"],0)
    def test_fees(self):
        b=self.bars([(100,100,100,100)]*3)
        r=simulate(b,pd.Series([1,0,0]),fee_bps=10,slippage_bps=0)
        t=r["trades"][0]
        self.assertAlmostEqual(r["net_profit"],-t["quantity"]*.2)
        self.assertAlmostEqual(t["pnl"],r["net_profit"])
