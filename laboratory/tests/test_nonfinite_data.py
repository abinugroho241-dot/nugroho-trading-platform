import tempfile
import unittest
from pathlib import Path
from trading_lab.data import load_ohlcv, DataQualityError

class NonfiniteDataTests(unittest.TestCase):
    def test_nonfinite_fields(self):
        for column in ("open","high","low","close","volume"):
            for value in ("inf","-inf"):
                with self.subTest(column=column,value=value), tempfile.TemporaryDirectory() as d:
                    row=dict(open="100",high="101",low="99",close="100",volume="10")
                    row[column]=value
                    p=Path(d)/"data.csv"
                    p.write_text("timestamp,open,high,low,close,volume\n2024-01-01T00:00:00Z,"+",".join(row.values())+"\n")
                    with self.assertRaises(DataQualityError):
                        load_ohlcv(p,as_of="2024-01-02T00:00:00Z",symbol="TEST",market="custom",source="fixture",timeframe="1d")
