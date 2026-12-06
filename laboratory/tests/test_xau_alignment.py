import unittest
import pandas as pd
from trading_lab.xau_alignment import align_completed, confirm_targets

class TestAlignment(unittest.TestCase):
    def test_no_future_and_stale(self):
        l=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T00:59Z","2024-01-02T01:00Z","2024-01-02T02:01Z"],utc=True)})
        h=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T01:00Z"],utc=True),"trend":[1]})
        r=align_completed(l,h,["trend"],max_age_minutes=60)
        self.assertTrue(pd.isna(r.trend.iloc[0]))
        self.assertEqual(r.trend.iloc[1],1)
        self.assertTrue(pd.isna(r.trend.iloc[2]))
    def test_rejects_invalid_age(self):
        lower=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T01:00Z"],utc=True)})
        higher=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T01:00Z"],utc=True),"trend":[1]})
        for age in (0,-1,float("nan"),float("inf"),True):
            with self.subTest(age=age), self.assertRaises(ValueError):
                align_completed(lower,higher,["trend"],max_age_minutes=age)
    def test_rejects_ambiguous_columns(self):
        lower=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T01:00Z"],utc=True)})
        higher=pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T01:00Z"],utc=True),"trend":[1]})
        for columns in (["timestamp"],["trend","trend"],[],"trend"):
            with self.subTest(columns=columns), self.assertRaises(ValueError):
                align_completed(lower,higher,columns,max_age_minutes=60)
    def test_target_confirmation_uses_completed_higher_bar_only(self):
        lower=pd.DataFrame({"timestamp":pd.to_datetime([
            "2024-01-02T00:59Z","2024-01-02T01:00Z","2024-01-02T01:30Z"],utc=True)})
        higher=pd.DataFrame({"timestamp":pd.to_datetime([
            "2024-01-02T01:00Z","2024-01-02T02:00Z"],utc=True)})
        out=confirm_targets(lower,pd.Series([1,1,-1]),higher,pd.Series([1,-1]),
                            max_age_minutes=90)
        self.assertEqual(out.tolist(),[0,1,0])

    def test_later_fold_index_cannot_shift_future_confirmation_backwards(self):
        times = pd.date_range("2024-01-01", periods=4, freq="h", tz="UTC")
        lower = pd.DataFrame({"timestamp": times}, index=range(2, 6))
        higher = pd.DataFrame({"timestamp": times[2:]})
        lower_targets = pd.Series(1, index=lower.index)
        out = confirm_targets(lower, lower_targets, higher, pd.Series([1, 1]),
                              max_age_minutes=60)
        pd.testing.assert_series_equal(out, pd.Series([0, 0, 1, 1], index=lower.index))
