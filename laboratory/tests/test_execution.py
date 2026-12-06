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
    def test_contract_size_and_margin_cap(self):
        r=self.run_case([(100,100,100,100)]*3,[1,0,0],capital=1000,
                        risk_fraction=.5,stop_fraction=.02,
                        contract={"contract_size":1,"min_lot":.01,"lot_step":.01,"leverage":1})
        self.assertEqual(len(r["equity"]),3)
        trade=r["trades"][0]
        self.assertEqual(trade["lots"],10)
        self.assertEqual(trade["quantity"],10)
        self.assertLessEqual(trade["margin_required"],1000)
        self.assertEqual(r["contract_model"],"lot_sizing_with_initial_margin_cap")
    def test_contract_minimum_lot_infeasible(self):
        r=self.run_case([(100,100,100,100)]*3,[1,0,0],capital=100,
                        risk_fraction=.01,stop_fraction=.02,
                        contract={"contract_size":100,"min_lot":.01,"lot_step":.01,"leverage":100})
        self.assertEqual(r["trades"],[])
        self.assertEqual(len(r["equity"]),3)
    def test_zero_quantity_does_not_leave_phantom_position(self):
        price=1e150
        r=self.run_case([(price,price,price,price)]*3,[1,0,0],capital=1e-320)
        self.assertEqual(r["trades"],[])
        self.assertEqual(r["open_side"],0)
        self.assertTrue((r["equity"]==1e-320).all())
    def test_incomplete_contract_rejected(self):
        with self.assertRaises(ValueError):
            self.run_case([(100,100,100,100)]*2,[1,0],contract={"contract_size":100})
