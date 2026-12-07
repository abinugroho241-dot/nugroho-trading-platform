import hashlib
from io import BytesIO
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import pandas as pd

from trading_lab.data import DataQualityError
from trading_lab.sepaul_archive import parse_m1_year


class SepaulArchiveTests(unittest.TestCase):
    def test_open_year_filter_and_close_timestamp(self):
        buffer = BytesIO()
        with ZipFile(buffer, "w") as archive:
            archive.writestr(
                "xauusd_m1.csv",
                "time,open,high,low,close,tick_volume,spread,real_volume\n"
                "2024-12-31 23:59:00,2000,2002,1999,2001,5,2,0\n"
                "2025-12-31 23:59:00,2500,2502,2499,2501,7,3,0\n",
            )
        blob = buffer.getvalue()
        with self.assertRaisesRegex(DataQualityError, "SHA-256"):
            parse_m1_year(blob, 2025)
        with patch("trading_lab.sepaul_archive.ARCHIVE_SHA256", hashlib.sha256(blob).hexdigest()):
            bars = parse_m1_year(blob, 2025)
        self.assertEqual(bars.timestamp.tolist(), [pd.Timestamp("2026-01-01T00:00:00Z")])
        self.assertEqual(bars.volume.tolist(), [7])
        self.assertEqual(list(bars.columns), ["timestamp", "open", "high", "low", "close", "volume"])
