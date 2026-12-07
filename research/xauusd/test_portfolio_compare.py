import unittest
import pandas as pd
import mb48_engine as mb
import as01_timing_engine as mtf
from portfolio_compare_run import replay

class Equivalence(unittest.TestCase):
    def test_individual(self):
        for name,n,engine in [('MB49-09',15,mb),('MTF60',1,mtf),('MTF65',1,mtf)]:
            for side in (1,-1):
                t=pd.date_range('2024-01-02 02:00',periods=60,freq='min',tz='UTC')
                raw=pd.DataFrame(dict(time=t,open=2000.,high=2009.,low=1991.,close=2000.))
                idx=t[::n]; b=pd.DataFrame(index=idx)
                s=pd.Series(0,index=idx);s.iloc[0]=side;s.iloc[2]=side
                engine.setups=lambda x:s
                engine.entry_allowed=lambda x:x.tz_convert('Asia/Jakarta').hour==9
                kw=dict(max_age=n)
                if engine is mtf:kw['fill_only']=True
                a,_,_=engine.replay(raw,b,n,**kw)
                j,_,_,_=replay(raw,[(name,s,n)],.32,.04)
                pd.testing.assert_frame_equal(a[j.columns.drop('source')],j.drop(columns='source'))
    def test_duplicate(self):
        t=pd.date_range('2024-01-02 02:00',periods=5,freq='min',tz='UTC')
        raw=pd.DataFrame(dict(time=t,open=2000.,high=2009.,low=1991.,close=2000.))
        s=pd.Series([1,0,0,0,0],index=t)
        j,_,c,d=replay(raw,[('MTF60',s,1),('MTF65',s,1)],.32,.04)
        self.assertEqual((len(j),c,d),(1,0,1))
        j,_,c,d=replay(raw,[('MTF60',s,1),('MTF65',-s,1)],.32,.04)
        self.assertEqual((len(j),c,d),(0,1,0))
if __name__=='__main__':unittest.main()
