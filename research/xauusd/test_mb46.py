import unittest
import numpy as np
import pandas as pd
from mb46_filters import filters
class Test(unittest.TestCase):
    def test_prefix(self):
        rng=np.random.default_rng(46)
        c=2000+rng.normal(size=400).cumsum()
        b=pd.DataFrame(dict(open=c-.1,close=c,high=c+1,low=c-1))
        s=pd.Series(rng.choice([-1,0,1],400))
        full=dict(filters(b,s)); short=dict(filters(b.iloc[:300],s.iloc[:300]))
        self.assertEqual(len(full),11)
        for k,v in full.items():
            pd.testing.assert_series_equal(v.iloc[:300],short[k])
            self.assertTrue(((v==0)|(v==s)).all())
if __name__=="__main__":unittest.main()
