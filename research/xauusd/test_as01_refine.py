import unittest
import pandas as pd
import numpy as np
from as01_refine_signals import candidates
class Test(unittest.TestCase):
    def test_prefix(self):
        t=pd.date_range("2024-01-01",periods=500,freq="15min",tz="UTC")
        c=2000+np.random.default_rng(4).normal(size=len(t)).cumsum()
        b=pd.DataFrame(dict(open=c,close=c,high=c+1,low=c-1),index=t)
        a=list(candidates(b));p=list(candidates(b.iloc[:400]))
        self.assertEqual(len(a),5)
        for x,y in zip(a,p):
            pd.testing.assert_series_equal(x[1].iloc[:400],y[1])
            self.assertTrue(set(x[1].unique())<={-1,0,1})
if __name__=="__main__":unittest.main()
