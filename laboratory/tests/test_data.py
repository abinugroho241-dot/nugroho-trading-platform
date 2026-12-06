import tempfile
from pathlib import Path
import unittest
import pandas as pd
from trading_lab import load_ohlcv, DataQualityError

ASOF = '2026-12-05T00:00:00+00:00'
BASE = [
 {'timestamp':'2025-01-01T00:00:00+00:00','open':100,'high':105,'low':98,'close':104},
 {'timestamp':'2025-01-02T00:00:00+00:00','open':104,'high':106,'low':102,'close':103},
]

class TestDataEngine(unittest.TestCase):
    def ingest(self, rows, market="synthetic_test_only"):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'candles.csv'
            pd.DataFrame(rows).to_csv(p,index=False)
            return load_ohlcv(p,as_of=ASOF,symbol='TEST',market=market,source='unit_test',timeframe='1D')

    def test_valid_dataset_preserves_missing_volume(self):
        frame, report = self.ingest(BASE)
        self.assertEqual(len(frame), 2)
        self.assertTrue(frame.volume.isna().all())
        self.assertEqual(report['twenty_year_data'], 'NOT AVAILABLE')
        self.assertEqual(report['missing_volume'], 2)

    def test_reject_invalid_ohlc(self):
        with self.assertRaises(DataQualityError): self.ingest([dict(BASE[0], high=90), BASE[1]])

    def test_reject_duplicates(self):
        with self.assertRaises(DataQualityError): self.ingest([BASE[0],BASE[0]])

    def test_reject_timezone_naive(self):
        with self.assertRaises(DataQualityError): self.ingest([dict(BASE[0],timestamp='2025-01-01'),BASE[1]])

    def test_reject_nonmonotonic(self):
        with self.assertRaises(DataQualityError): self.ingest(BASE[::-1])

    def test_reject_negative_volume(self):
        with self.assertRaises(DataQualityError): self.ingest([dict(BASE[0],volume=-3),dict(BASE[1],volume=1)])

    def test_reject_outside_window(self):
        old=[dict(x,timestamp=x['timestamp'].replace('2025','2000')) for x in BASE]
        with self.assertRaises(DataQualityError): self.ingest(old)

    def test_signed_futures_preserved_only_for_audit(self):
        rows = [dict(BASE[0], open=1, high=2, low=-4, close=-3)]
        frame, audit = self.ingest(rows, market="futures")
        self.assertEqual(frame.close.iloc[0], -3)
        self.assertTrue(any("Signed futures" in x for x in audit["limitations"]))
        with self.assertRaises(DataQualityError):
            self.ingest(rows, market="gold")

    def test_invalid_volume_differs_from_missing_volume(self):
        with self.assertRaises(DataQualityError):
            self.ingest([dict(BASE[0], volume="unknown")])

if __name__ == '__main__': unittest.main()
