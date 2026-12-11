import unittest
import numpy as np
import pandas as pd
from edge_v5 import exits,clock_audit
class TestV5(unittest.TestCase):
 def test_gap_exit(self):
    ids,j,k=exits(np.array([0,1,2,10,11]),np.array([0]),3)
    np.testing.assert_array_equal(k,[3])
 def test_gap_entry(self):
    self.assertEqual(len(exits(np.array([0,3,4,5]),np.array([0]),1)[0]),0)
 def test_clock(self):
    idx=pd.date_range('2021-01-01',periods=600,freq='min',tz='UTC')
    d=pd.DataFrame({k:np.arange(600.) for k in ('open','high','low','close')},index=idx)
    ref=d.close.resample('60min').last().to_frame();ref.index+=pd.Timedelta(hours=2)
    x=clock_audit(d,ref)
    self.assertEqual(x.loc[x.median_error.idxmin(),'shift'],2)
if __name__=='__main__':unittest.main()
