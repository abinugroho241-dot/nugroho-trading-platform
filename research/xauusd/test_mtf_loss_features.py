import unittest
import pandas as pd
from mtf_loss_features import enrich
class TestFeatures(unittest.TestCase):
    def setUp(self):
        t=pd.Timestamp('2023-01-03 02:05',tz='UTC')
        self.j=pd.DataFrame(dict(entry_time=[t],signal_age_min=[0],side=[1],pnl=[3.]))
        self.f=pd.DataFrame(dict(signal_close=[t,t],side=[1,1],source_tf=[1,5],sweep_time=[t-pd.Timedelta(minutes=2),t-pd.Timedelta(minutes=10)]))
    def test_conservation(self):
        r=enrich(self.j,self.f,1)
        self.assertEqual(r.trade_id.nunique(),1)
        self.assertEqual(r.allocated_pnl.sum(),3)
    def test_duplicate(self):
        with self.assertRaises(AssertionError): enrich(self.j,pd.concat([self.f,self.f]),1)
    def test_future_sweep(self):
        f=self.f.copy();f['sweep_time']=f.signal_close
        with self.assertRaises(AssertionError): enrich(self.j,f,1)
    def test_missing(self):
        with self.assertRaises(AssertionError): enrich(self.j,self.f.iloc[:0],1)
if __name__=='__main__':unittest.main()
