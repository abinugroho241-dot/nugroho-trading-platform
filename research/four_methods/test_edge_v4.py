import unittest
import numpy as np
from edge_v4 import forward,block_p
class TestV4(unittest.TestCase):
 def test_next_open(self):
    ids,x=forward(np.arange(5),np.array([100.,101.,104.,105.,106.]),np.array([0]),2)
    np.testing.assert_array_equal(ids,[0])
    np.testing.assert_allclose(x,[4.])
 def test_gap(self):
    ids,x=forward(np.array([0,1,3,4]),np.arange(4.),np.array([0]),2)
    self.assertEqual(len(ids),0)
 def test_null(self):
    self.assertEqual(block_p(np.zeros(60)),1.)
 def test_positive(self):
    self.assertLess(block_p(np.ones(60),B=999),.01)
if __name__=='__main__':unittest.main()
