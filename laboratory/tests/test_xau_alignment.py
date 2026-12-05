import unittest
import pandas as pd
from trading_lab.xau_alignment import align_completed

class TestAlignment(unittest.TestCase):
    def test_no_future_and_stale(self):
        l=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T00:59Z","2024-01-02T01:00Z","2024-01-02T02:01Z"],utc=True)})
        h=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T01:00Z"],utc=True),"trend":[1]})
        r=align_completed(l,h,["trend"],max_age_minutes=60)
        self.assertTrue(pd.isna(r.trend.iloc[0]))
        self.assertEqual(r.trend.iloc[1],1)
        self.assertTrue(pd.isna(r.trend.iloc[2]))
