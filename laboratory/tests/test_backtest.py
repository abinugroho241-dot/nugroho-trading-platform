import unittest
import pandas as pd
from trading_lab.backtest import run_backtest

class BacktestTests(unittest.TestCase):
    def setUp(self):
        self.bars = pd.DataFrame({"timestamp": pd.date_range("2024-01-01", periods=3, tz="UTC"),
                                  "open": [10., 20., 30.], "close": [15., 25., 35.]})
        self.targets = pd.Series([1, 0, 1])

    def test_next_open(self):
        r = run_backtest(self.bars, self.targets, capital=100, fee_bps=0, slippage_bps=0)
        self.assertEqual(r["equity"].tolist(), [100, 125, 150])
        self.assertEqual(r["closed_trade_pnl"], [50])
        self.assertFalse(r["open_position"])

    def test_costs(self):
        r = run_backtest(self.bars, self.targets, capital=100, fee_bps=100, slippage_bps=100)
        self.assertAlmostEqual(r["equity"].iloc[-1], 150 * (0.99 / 1.01)**2)

    def test_spread_costs_entry_exit_and_liquidation_mark(self):
        r = run_backtest(self.bars, self.targets, capital=100, fee_bps=0,
                         slippage_bps=0, spread_bps=20)
        self.assertLess(r["equity"].iloc[-1], 150)
        self.assertAlmostEqual(r["equity"].iloc[1], 100 * (25 / 20.02) * .999)

    def test_invalid_spread_rejected(self):
        with self.assertRaises(ValueError):
            run_backtest(self.bars, self.targets, spread_bps=10000)
        with self.assertRaises(ValueError):
            run_backtest(self.bars,self.targets,fee_bps=9000,slippage_bps=1000)

    def test_misaligned(self):
        with self.assertRaises(ValueError):
            run_backtest(self.bars, pd.Series([1, 0]))

    def test_flat(self):
        r = run_backtest(self.bars, pd.Series([0, 0, 0]))
        self.assertEqual(r["net_profit"], 0)
        self.assertEqual(r["max_drawdown"], 0)
        self.assertIsNone(r["sharpe"])
