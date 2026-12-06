import ctypes,unittest,numpy as np
from pathlib import Path
class EngineTests(unittest.TestCase):
 def simulate(self,spread,dist):
  lib=ctypes.CDLL(str(Path('quant_engine.so').resolve()));p=np.ctypeslib.ndpointer(dtype=np.float64,flags='C_CONTIGUOUS');i=np.ctypeslib.ndpointer(dtype=np.int64,flags='C_CONTIGUOUS');cnt=np.ctypeslib.ndpointer(dtype=np.int32,flags='C_CONTIGUOUS');lib.run.argtypes=[ctypes.c_int,p,p,p,i,ctypes.c_int,ctypes.c_double,ctypes.c_double,p,p,cnt];lib.run.restype=ctypes.c_int
  b=np.array([[100.,102.,98.,100.]]*5);a=np.full(5,dist);s=np.array([1.,0,0,0,0]);t=np.arange(5,dtype=np.int64)*300000000000;curve=np.zeros(5);ledger=np.zeros((5,7));counts=np.zeros(2,dtype=np.int32);n=lib.run(5,b,a,s,t,1,2.,spread,curve,ledger,counts);return n,ledger,counts
 def test_minimum_lot_rejects_excess_risk(self):
  n,_,c=self.simulate(.32,2.);self.assertEqual(n,0);self.assertEqual(c[0],1)
 def test_stop_priority_and_next_open(self):
  n,l,_=self.simulate(.32,.5);self.assertEqual(n,1);self.assertEqual(l[0,0],1);self.assertEqual(l[0,6],0);self.assertLess(l[0,3],0)
if __name__=='__main__':unittest.main()
