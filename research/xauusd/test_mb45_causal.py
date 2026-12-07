import unittest
from unittest.mock import patch
import pandas as pd
import mb45_engine as e
from mb45_variants import variants

class Causal(unittest.TestCase):
    def test_entry_minute_stop(self):
        t=pd.date_range("2024-01-02 02:00",periods=3,freq="min",tz="UTC")
        b=pd.DataFrame({"open":[2000]*3,"high":[2000,2010,2000],"low":[2000,1990,2000],"close":[2000]*3},index=t)
        with patch.object(e,"setups",return_value=pd.Series([1,0,0],index=t)):
            j,eq,pos=e.replay(b.rename_axis("time").reset_index(),b,1)
        self.assertEqual(len(j),1)
        self.assertEqual(j.iloc[0].reason,"SL")
        self.assertEqual(j.iloc[0].entry_time,j.iloc[0].exit_time)
    def test_reverse_and_hours(self):
        t=pd.date_range("2024-01-02",periods=120,freq="min",tz="UTC")
        b=pd.DataFrame({"open":2000.,"high":2001.,"low":1999.,"close":2000.},index=t)
        v=list(variants(b,1))
        self.assertEqual(len(v),9)
        self.assertTrue(v[1][1].equals(-v[0][1]))
        self.assertEqual([x[2] for x in v[-3:]],[9,14,15])
if __name__=="__main__":unittest.main()
