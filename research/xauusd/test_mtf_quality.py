import unittest
import pandas as pd
from mtf_quality_signals import mask
class Quality(unittest.TestCase):
    def test_prefix(self):
        f=pd.DataFrame(dict(wick=[6.]*50,body=[1.]*50,sweep_depth=[.2]*50,mss_distance=[.1]*50,atr14=[.4]*49+[100.]))
        for c in range(60,70):
            pd.testing.assert_series_equal(mask(f,c).iloc[:40],mask(f.iloc[:40],c))
    def test_threshold(self):
        f=pd.DataFrame(dict(wick=[4.,8.],body=[1.,1.],sweep_depth=[.01,.2],mss_distance=[.6,.1],atr14=[.4,.4]))
        self.assertEqual(mask(f,65).tolist(),[False,True])
        self.assertEqual(mask(f,66).tolist(),[False,True])
if __name__=='__main__':unittest.main()
