import unittest
import numpy as np
from edge_v3 import excursions,hac
class TestExcursions(unittest.TestCase):
 def test_direction(self):
    t=np.arange(4);o=np.full(4,100.);h=np.array([100.,103.,102.,100.]);l=np.array([100.,99.,98.,100.])
    for s,expected in [(1,[3,2]),(-1,[2,3])]:
     np.testing.assert_allclose(excursions(t,o,h,l,np.array([0]),s,2)[0],expected)
 def test_gap(self):
    t=np.array([0,1,3]);o=np.full(3,100.)
    self.assertTrue(np.isnan(excursions(t,o,o,o,np.array([0]),1,2)).all())
 def test_short_sample(self):
    self.assertEqual(hac(np.ones(12)),1.)
if __name__=='__main__':unittest.main()
