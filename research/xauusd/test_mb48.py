import unittest
import pandas as pd
import numpy as np
from mb48_signals import candidates
class Test(unittest.TestCase):
    def test_prefix(self):
        rng=np.random.default_rng(48);c=100+rng.normal(size=500).cumsum()
        b=pd.DataFrame(dict(open=c,close=c+.1,high=c+1,low=c-1),index=pd.date_range("2021-01-01",periods=500,freq="15min",tz="UTC"))
        a=dict(candidates(b));z=dict(candidates(b.iloc[:400]))
        self.assertEqual(len(a),11)
        for k in a:pd.testing.assert_series_equal(a[k].iloc[:400],z[k])
if __name__=="__main__":unittest.main()
