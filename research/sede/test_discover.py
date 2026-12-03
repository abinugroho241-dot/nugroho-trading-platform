import unittest
import numpy as np
import pandas as pd
from discover import bh, flags, FEATURES

class Tests(unittest.TestCase):
    def test_bh(self):
        np.testing.assert_allclose(bh([.01,.04,.03,.002]),[.02,.04,.04,.008])
    def test_no_future_dependency(self):
        idx=pd.date_range('2020-01-01',periods=45,freq='1min',tz='UTC'); p=np.arange(45)+100.; b=pd.DataFrame({'open':p,'high':p+1,'low':p-.1,'close':p+.5,'volume':np.arange(45)+1},index=idx)
        base=flags(b,1); b.iloc[35:,:]=1000; changed=flags(b,1)
        for a,c in zip(base,changed): np.testing.assert_equal(a[:35],c[:35])
    def test_gap_resets_roll(self):
        idx=pd.date_range('2020-01-01',periods=50,freq='1min',tz='UTC').delete(25); p=np.arange(49)+100.; b=pd.DataFrame({'open':p,'high':p+.6,'low':p-.1,'close':p+.5,'volume':1},index=idx)
        f=dict(zip(FEATURES,flags(b,1))); self.assertTrue(f['break_high20'][24]); self.assertFalse(f['break_high20'][25]); self.assertTrue(f['break_high20'][45])

if __name__=='__main__': unittest.main()
