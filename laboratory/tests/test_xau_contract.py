import unittest
from trading_lab.xau_contract import size_trade

class TestContract(unittest.TestCase):
    def test_minimum_lot(self):
        r=size_trade(100,2500,2498,contract_size=100,min_lot=.01,lot_step=.01,leverage=100)
        self.assertEqual(r["lots"],0)
        self.assertEqual(r["minimum_risk_capital"],200)
    def test_rounding(self):
        r=size_trade(1000,2500,2498,contract_size=100,min_lot=.01,lot_step=.01,leverage=100,roundtrip_cost_per_oz=.2)
        self.assertEqual(r["lots"],.04)
        self.assertLessEqual(r["planned_loss"],10)
    def test_margin(self):
        r=size_trade(100,2500,2499.9,contract_size=100,min_lot=.01,lot_step=.01,leverage=10)
        self.assertEqual(r["lots"],0)
