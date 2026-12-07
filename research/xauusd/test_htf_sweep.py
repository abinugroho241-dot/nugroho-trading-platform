import unittest
import pandas as pd
from htf_sweep_signals import signals
class Test(unittest.TestCase):
    def test_closed_reference(self):
        t=pd.date_range("2024-01-01 08:00",periods=4,freq="15min",tz="UTC")
        b=pd.DataFrame(dict(high=[101,103,104,105],low=[94,98,100,101],close=[99,102,103,104]),index=t)
        h=pd.DataFrame(dict(high=[110,200],low=[95,1]),index=[t[0]-pd.Timedelta(hours=1),t[0]])
        s=signals(b,h,15,60)
        self.assertEqual(s.iloc[1],1)
        pd.testing.assert_series_equal(s,signals(b,h.iloc[:1],15,60))
        self.assertEqual(signals(b.drop(t[1]),h,15,60).iloc[1],0)
if __name__=="__main__":unittest.main()
