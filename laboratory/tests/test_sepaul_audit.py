import unittest

import pandas as pd

from trading_lab.sepaul_audit import audit_native_bars


class SepaulAuditTests(unittest.TestCase):
    def test_zero_months_and_cross_month_gaps(self):
        rows = pd.DataFrame({
            "time": ["2025-01-31 23:59:00", "2025-03-01 00:00:00", "2025-03-01 00:00:00"],
            "open": [100, 101, 102], "high": [101, 102, 99],
            "low": [99, 100, 98], "close": [100, 101, 102],
            "tick_volume": [1, 2, -1], "spread": [1, 0, -1],
        })
        report = audit_native_bars(rows, minutes=1)
        self.assertEqual(report["monthly_rows"], {"2025-01": 1, "2025-02": 0, "2025-03": 2})
        self.assertEqual(report["monthly_long_intervals_by_later_open"]["2025-03"], 1)
        self.assertEqual(report["last_close_utc"], "2025-03-01T00:01:00+00:00")
        for key in ("duplicates", "invalid_ohlc", "invalid_tick_volume", "invalid_spread_points", "zero_spread_points"):
            self.assertEqual(report[key], 1, key)
