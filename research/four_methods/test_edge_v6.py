import unittest
import numpy as np
import pandas as pd
from edge_v6 import simulate,align
class TestV6(unittest.TestCase):
 def test_stop_priority(self):
    t=np.arange(4);o=np.full(4,100.);h=np.full(4,110.);l=np.full(4,90.)
    r=simulate(t,o,h,l,np.array([0]),np.array([1]),1.,2.,.42,15)
    self.assertEqual(r[0][6],1)
 def test_gap(self):
    t=np.array([0,1,20]);o=np.full(3,100.)
    r=simulate(t,o,o,o,np.array([0]),np.array([1]),1.,2.,.42,15)
    self.assertEqual(r[0][6],3);self.assertEqual(r[0][7],19)
 def test_timeout(self):
    t=np.arange(4);o=np.full(4,100.);h=o.copy();h[2]=110.
    r=simulate(t,o,h,o,np.array([0]),np.array([1]),1.,2.,.42,1)
    self.assertEqual(r[0][6],4)
 def test_alignment(self):
    idx=pd.date_range('2021-01-01 04:00',periods=2,freq='4h')
    target=pd.date_range('2021-01-01 03:00',periods=3,freq='h')
    np.testing.assert_array_equal(align(pd.DataFrame(index=idx),[1,-1],target,240),[0,1,1])
if __name__=='__main__':unittest.main()
