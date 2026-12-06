import unittest
import pandas as pd
from trading_lab.xau_quotes import quote_bars

class TestQuotes(unittest.TestCase):
    def fixture(self):
        return pd.DataFrame({"timestamp":pd.to_datetime(["2024-01-02T00:00:00Z","2024-01-02T00:00:59Z","2024-01-02T00:01:00Z"],utc=True),"bid":[2000,2001,2002],"ask":[2000.2,2001.3,2002.2]})
    def test_closed_bar(self):
        b=quote_bars(self.fixture())
        self.assertEqual(len(b),1)
        self.assertEqual(b.bid_close.iloc[0],2001)
        self.assertEqual(b.ticks.iloc[0],2)
        self.assertAlmostEqual(b.spread_max.iloc[0],.3)
    def test_crossed_quote(self):
        q=self.fixture()
        q.loc[0,"ask"]=1999
        with self.assertRaises(ValueError): quote_bars(q)
    def test_future_invariance(self):
        q=self.fixture()
        b=quote_bars(q)
        q.loc[2,"bid"]=3000
        q.loc[2,"ask"]=3001
        pd.testing.assert_frame_equal(b,quote_bars(q))
