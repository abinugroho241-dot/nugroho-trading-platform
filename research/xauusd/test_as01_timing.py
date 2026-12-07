import unittest
import pandas as pd
import numpy as np
import as01_timing_engine as e
from as01_timing_signals import candidates
class Test(unittest.TestCase):
    def test_fill_boundary(self):
        t=pd.date_range("2024-01-02 01:30",periods=5,freq="15min",tz="UTC")
        b=pd.DataFrame(dict(open=2000.,high=2001.,low=1999.,close=2000.),index=t)
        raw=b.reset_index(names="time")
        e.setups=lambda x:pd.Series([0,1,0,0,0],index=x.index)
        e.entry_allowed=lambda t:t.tz_convert("Asia/Jakarta").hour==9
        old,_,_=e.replay(raw,b,15,max_age=0)
        new,_,_=e.replay(raw,b,15,max_age=0,fill_only=True)
        self.assertEqual(len(old),0)
        self.assertEqual(len(new),1)
        self.assertEqual(new.entry_time.iloc[0],t[2])
    def test_prefix(self):
        t=pd.date_range("2024-01-01",periods=500,freq="15min",tz="UTC")
        c=2000+np.random.default_rng(4).normal(size=len(t)).cumsum()
        b=pd.DataFrame(dict(open=c,close=c,high=c+1,low=c-1),index=t)
        a=list(candidates(b));p=list(candidates(b.iloc[:400]))
        self.assertEqual(len(a),9)
        for x,y in zip(a,p):pd.testing.assert_series_equal(x[1].iloc[:400],y[1])
if __name__=="__main__":unittest.main()
