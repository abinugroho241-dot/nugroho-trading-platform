import unittest
import numpy as np
import pandas as pd
from mb49_mtf_signals import asian_mss,confirmed_mtf
class Test(unittest.TestCase):
    def test_prefix(self):
        rng=np.random.default_rng(4)
        t=pd.date_range("2024-01-01",periods=3000,freq="min",tz="UTC")
        c=2000+rng.normal(size=len(t)).cumsum()
        b=pd.DataFrame(dict(open=c,close=c,high=c+1,low=c-1),index=t)
        h=b.resample("15min").agg(dict(open="first",close="last",high="max",low="min"))
        pd.testing.assert_series_equal(asian_mss(b).iloc[:1500],asian_mss(b.iloc[:1500]))
        pd.testing.assert_series_equal(confirmed_mtf(b,h,1).iloc[:1499],confirmed_mtf(b.iloc[:1499],h.iloc[:100],1))
if __name__=="__main__":unittest.main()
