"""Offline tests; invented fixtures are NEVER treated as market history."""
import io
import hashlib
import unittest
import zipfile
import pandas as pd
from trading_lab.binance_archive import parse_monthly_zip, monthly_url, verify_checksum, ArchiveError

def fixture(microseconds=False, close_override=None):
    scale = 1000 if microseconds else 1
    start = int(pd.Timestamp("2025-01-01T00:00:00Z").timestamp()*1000)*scale
    duration = 60000*scale
    close = start+duration-1 if close_override is None else close_override
    line = f"{start},100,105,98,103,10,{close},1000,5,1,100,0\n"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr("BTCUSDT-1m-2025-01.csv", line)
    return buf.getvalue()

class BinanceArchiveTests(unittest.TestCase):
    def parse(self, raw, **kwargs):
        return parse_monthly_zip(raw, symbol="BTCUSDT", timeframe="1m", year=2025, month=1, **kwargs)

    def test_url(self):
        self.assertEqual(monthly_url("btc/usdt", "M1", 2025, 1),
            "https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/1m/BTCUSDT-1m-2025-01.zip")

    def test_millisecond_timestamp(self):
        df = self.parse(fixture())
        self.assertEqual(df.timestamp.iloc[0], pd.Timestamp("2025-01-01T00:01:00Z"))
        self.assertEqual(float(df.close.iloc[0]), 103)

    def test_microsecond_timestamp(self):
        df = self.parse(fixture(microseconds=True))
        self.assertEqual(df.timestamp.iloc[0], pd.Timestamp("2025-01-01T00:01:00Z"))

    def test_reject_invalid_close_time(self):
        with self.assertRaises(ArchiveError): self.parse(fixture(close_override=12))

    def test_reject_wrong_archive_month(self):
        with self.assertRaises(ArchiveError):
            parse_monthly_zip(fixture(), symbol="BTCUSDT", timeframe="1m", year=2025, month=2)

    def test_sha256_integrity(self):
        raw = fixture()
        filename = "BTCUSDT-1m-2025-01.zip"
        digest = hashlib.sha256(raw).hexdigest()
        self.assertEqual(verify_checksum(raw, digest+"  "+filename, filename), digest)
        with self.assertRaises(ArchiveError):
            verify_checksum(raw, "0"*64+"  "+filename, filename)

    def test_checksum_filename_must_match(self):
        raw=fixture()
        with self.assertRaises(ArchiveError):
            verify_checksum(raw, hashlib.sha256(raw).hexdigest()+"  other.zip",
                            "BTCUSDT-1m-2025-01.zip")

    def test_weekly_not_certified(self):
        with self.assertRaises(ArchiveError):
            parse_monthly_zip(fixture(),symbol="BTCUSDT",timeframe="1w",year=2025,month=1)

    def test_bad_zip(self):
        with self.assertRaises(ArchiveError): self.parse(b"not a zip")

if __name__ == "__main__":
    unittest.main()
