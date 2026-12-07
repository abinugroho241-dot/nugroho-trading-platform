import unittest
import pandas as pd
import numpy as np
from mb49_as_signals import candidates
from mb49_mtf_signals import asian_mss
class Test(unittest.TestCase):
    def test_candidates(self):
        t=pd.date_range("2024-01-01",periods=500,freq="15min",tz="UTC")
        c=2000+np.random.default_rng(4).normal(size=len(t)).cumsum()
        b=pd.DataFrame(dict(open=c,close=c,high=c+1,low=c-1),index=t)
        a=list(candidates(b));p=list(candidates(b.iloc[:400]))
        self.assertEqual(len(a),15)
        pd.testing.assert_series_equal(a[0][1],asian_mss(b))
        for x,y in zip(a,p):pd.testing.assert_series_equal(x[1].iloc[:400],y[1])
if __name__=="__main__":unittest.main()
