import unittest
import pandas as pd
from ltf_confirm_signals import union,setup
class TestConfirm(unittest.TestCase):
    def test_union(self):
        t=pd.date_range("2025-01-01",periods=10,freq="min",tz="UTC")
        b=pd.DataFrame(index=t)
        s=pd.Series([1],index=t[:1])
        q=union(b,[(s,5),(s,5)])
        self.assertEqual(q.sum(),1)
        self.assertEqual(q.iloc[4],1)
        self.assertEqual(q.iloc[:4].sum(),0)
        self.assertEqual(union(b,[(s,5),(-s,5)]).abs().sum(),0)
    def test_gap(self):
        t=pd.date_range("2025-01-01 01:00",periods=4,freq="min",tz="UTC").delete(1)
        b=pd.DataFrame(dict(open=[10,10,11],high=[11,12,13],low=[8,10,11],close=[10,12,13]),index=t)
        h=pd.DataFrame(dict(high=[15],low=[9]),index=[t[0]-pd.Timedelta(minutes=15)])
        self.assertEqual(setup(b,h,1,15,1,3,False).abs().sum(),0)
    def test_one_sweep_one_confirmation(self):
        t=pd.date_range("2025-01-01 01:00",periods=5,freq="min",tz="UTC")
        b=pd.DataFrame(dict(open=[10,10,11,12,13],high=[11,12,13,14,15],low=[8,10,11,12,13],close=[10,12,13,14,15]),index=t)
        h=pd.DataFrame(dict(high=[20],low=[9]),index=[t[0]-pd.Timedelta(minutes=15)])
        q=setup(b,h,1,15,1,3,False)
        self.assertEqual(q.tolist(),[0,1,0,0,0])
        for i in range(1,len(b)+1):
            self.assertEqual(setup(b.iloc[:i],h,1,15,1,3,False).tolist(),q.iloc[:i].tolist())
if __name__=="__main__":unittest.main()
