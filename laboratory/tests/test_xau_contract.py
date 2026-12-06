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

    def test_max_lot_and_volume_limit_cap_position(self):
        kwargs=dict(contract_size=100,min_lot=.01,lot_step=.01,leverage=2000,
                    risk_fraction=.5,max_lot=.03,volume_limit=.02)
        r=size_trade(250,2500,2450,**kwargs)
        self.assertEqual(r["lots"],.02)

    def test_hfm_premium_volume_caps(self):
        r=size_trade(250000,2500,2499.9,contract_size=100,min_lot=.01,
                     lot_step=.01,leverage=2000,max_lot=100,volume_limit=200,
                     risk_fraction=1)
        self.assertEqual(r["lots"],100)

    def test_volume_limit_below_minimum_lot_is_invalid(self):
        with self.assertRaises(ValueError):
            size_trade(1000,2500,2498,contract_size=100,min_lot=.01,lot_step=.01,
                       leverage=2000,volume_limit=.001)
