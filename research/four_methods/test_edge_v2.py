import unittest
import numpy as np
from edge_v2 import execute
class TestExecution(unittest.TestCase):
 def run_case(self,h,l,hold=0,t=None):
    o=np.full(4,100.);t=np.arange(4) if t is None else np.array(t)
    return execute(t,o,np.array(h,dtype=float),np.array(l,dtype=float),np.array([0]),np.array([1]),np.array([1.]),2.,.42,hold)
 def test_stop_priority(self):
    self.assertAlmostEqual(self.run_case([100,104,100,100],[100,98,100,100])[0][2],-1.)
 def test_target(self):
    self.assertAlmostEqual(self.run_case([100,104,100,100],[100,100,100,100])[0][2],2.)
 def test_timeout_before_intrabar(self):
    self.assertEqual(self.run_case([100,100,104,100],[100,100,98,100],1)[0][3],3)
 def test_gap_entry_rejected(self):
    self.assertEqual(len(self.run_case([100]*4,[100]*4,t=[0,2,3,4])),0)
if __name__=='__main__':unittest.main()
