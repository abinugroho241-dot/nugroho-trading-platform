import unittest
import pandas as pd
from trading_lab.historical_manifest import aggregate

class HistoricalManifestTest(unittest.TestCase):
    def test_completed_windows_only(self):
        times=pd.to_datetime(["2025-01-01T00:00Z","2025-01-01T00:01Z","2025-01-01T00:02Z","2025-01-01T00:04Z"])
        bars=pd.DataFrame({"time":times,"open":[1,2,3,4],"high":[2,3,4,5],"low":[1,2,3,4],"close":[2,3,4,5],"tick_volume":[1,2,3,4]})
        out, partial=aggregate(bars,3)
        self.assertEqual(partial,1)
        self.assertEqual(len(out),1)
        self.assertEqual(out.timestamp.iloc[0],pd.Timestamp("2025-01-01T00:03Z"))
        self.assertEqual(out.volume.iloc[0],6)
        self.assertEqual(out.high.iloc[0],4)

    def test_m1_close_labels_and_target_boundary(self):
        times = pd.to_datetime(["2005-12-31T23:59Z", "2006-01-01T00:00Z",
                                "2025-12-31T23:59Z", "2026-01-01T00:00Z"])
        bars = pd.DataFrame({"time": times, "open": [1]*4, "high": [2]*4,
                             "low": [1]*4, "close": [2]*4, "tick_volume": [1]*4})
        out, _ = aggregate(bars, 1)
        self.assertEqual(list(out.timestamp), list(pd.to_datetime(
            ["2006-01-01T00:01Z", "2026-01-01T00:00Z"])))

    def test_weekly_monday_close_and_exclude_final_partial_window(self):
        times = pd.to_datetime(["2025-12-22T12:00Z", "2025-12-28T23:59Z",
                                "2025-12-29T00:00Z"])
        bars = pd.DataFrame({"time": times, "open": [1,2,3], "high": [2,3,4],
                             "low": [1,2,3], "close": [2,3,4], "tick_volume": [1,2,3]})
        out, _ = aggregate(bars, 10080)
        self.assertEqual(len(out), 1)
        self.assertEqual(out.timestamp.iloc[0], pd.Timestamp("2025-12-29T00:00Z"))
        self.assertEqual(out.volume.iloc[0], 3)
