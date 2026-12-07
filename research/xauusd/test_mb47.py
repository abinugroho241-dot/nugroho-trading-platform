import unittest
import pandas as pd
from mb47_signals import candidates
class Test(unittest.TestCase):
    def test_sweep(self):
        b=pd.DataFrame(dict(open=[10]*50,high=[11]*50,low=[9]*49+[8],close=[10]*49+[10.5]))
        full=dict(candidates(b))
        self.assertEqual(len(full),10)
        for k,s in full.items():
            self.assertEqual(s.iloc[-1],1)
            pd.testing.assert_series_equal(s.iloc[:-1],dict(candidates(b.iloc[:-1]))[k])
if __name__=="__main__":unittest.main()
