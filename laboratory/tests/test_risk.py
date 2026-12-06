import unittest
from trading_lab.risk import position_size, historical_tail_risk

class RiskTests(unittest.TestCase):
    def test_risk_budget(self):
        r = position_size(10000,100,95)
        self.assertEqual(r["quantity"],20)
        self.assertEqual(r["estimated_stop_loss"],100)
    def test_exposure_cap(self):
        r = position_size(10000,100,99.99,max_exposure=.5,cost_bps=10)
        self.assertLessEqual(r["notional"]*1.001,5000.000001)
        self.assertLessEqual(r["estimated_stop_loss"],100.000001)
    def test_short(self):
        self.assertEqual(position_size(10000,100,105)["side"],"short")
    def test_tail(self):
        r = historical_tail_risk([-.2,-.1,0,.1],confidence=.5)
        self.assertAlmostEqual(r["var"],.1)
        self.assertAlmostEqual(r["expected_shortfall"],.15)
    def test_invalid(self):
        with self.assertRaises(ValueError):
            position_size(10000,100,100)
        with self.assertRaises(ValueError):
            historical_tail_risk([])
