"""Synthetic regression fixtures only; not market-performance evidence."""
import unittest
import pandas as pd
from trading_lab.strategies import STRATEGIES, generate_targets


class StrategyCausalityTests(unittest.TestCase):
    def test_registered_strategies_do_not_depend_on_future_prices(self):
        configurations = {
            "buy_and_hold": {},
            "sma_cross": {"fast": 3, "slow": 8},
            "momentum": {"lookback": 5},
        }
        self.assertEqual(set(configurations), set(STRATEGIES))
        prices = [100 + (i % 11) - i / 20 for i in range(60)]
        bars = pd.DataFrame({"close": prices})
        for name, params in configurations.items():
            for direction in ("long", "short"):
                full = generate_targets(name, bars, direction=direction, **params)
                for cut in (1, 7, 15, 30, 59):
                    with self.subTest(strategy=name, direction=direction, cut=cut):
                        prefix = generate_targets(name, bars.iloc[:cut],
                                                  direction=direction, **params)
                        pd.testing.assert_series_equal(full.iloc[:cut], prefix)
                        changed = bars.copy()
                        changed.loc[cut:, "close"] *= 100
                        altered = generate_targets(name, changed,
                                                   direction=direction, **params)
                        pd.testing.assert_series_equal(full.iloc[:cut],
                                                       altered.iloc[:cut])
