"""Synthetic unit fixtures; not market history."""
import hashlib,io,unittest,zipfile
import pandas as pd
from trading_lab.history import assemble_history,months_in_window,HistoryError

def fake_archive(y,m,gap=False,duplicate=False):
    rows=[]
    for date in pd.date_range(f"{y}-{m:02d}-01",periods=32,freq="D",tz="UTC"):
        if date.month!=m or (gap and date.day==16): continue
        o=int(date.timestamp()*1000)
        rows.append(f"{o},100,110,90,105,10,{o+86400000-1},1,1,1,1,0")
    if duplicate: rows.append(rows[-1])
    out=io.BytesIO()
    with zipfile.ZipFile(out,"w") as z:z.writestr("bars.csv","\n".join(rows)+"\n")
    return out.getvalue()

def feeder(omit=None,gap=None,duplicate=None):
    def f(symbol,timeframe,year,month):
        if omit==(year,month):raise FileNotFoundError("missing")
        data=fake_archive(year,month,gap==(year,month),duplicate==(year,month))
        return data,{"checksum_verified":True,"sha256":hashlib.sha256(data).hexdigest(),
                     "url":"fixture:test-only"}
    return f

BASE=dict(symbol="BTCUSDT",timeframe="1d",start="2024-01-02T00:00:00Z",
          as_of="2024-03-01T00:00:00Z")
class HistoryTests(unittest.TestCase):
    def test_months(self):
        self.assertEqual(months_in_window("2024-12-30T23:00:00Z","2025-01-01T00:00:00Z"),
                         [(2024,12),(2025,1)])
    def test_valid_stitch(self):
        df,r=assemble_history(**BASE,fetcher=feeder())
        self.assertEqual(r["archive_months_verified"],2)
        self.assertEqual(r["quality"]["estimated_missing_candles"],0)
        self.assertEqual(r["data_integrity"],"PRELIMINARY_PASS")
        self.assertFalse(r["backtest_ready"])
        self.assertEqual(df.timestamp.iloc[-1],pd.Timestamp("2024-03-01T00:00:00Z"))
    def test_missing_archive_strict(self):
        with self.assertRaises(HistoryError):assemble_history(**BASE,fetcher=feeder(omit=(2024,2)))
    def test_missing_archive_partial(self):
        _,r=assemble_history(**BASE,fetcher=feeder(omit=(2024,2)),allow_incomplete=True)
        self.assertEqual(r["data_integrity"],"INCOMPLETE")
        self.assertEqual(len(r["archive_failures"]),1)
    def test_missing_bar_strict(self):
        with self.assertRaises(HistoryError):assemble_history(**BASE,fetcher=feeder(gap=(2024,2)))
    def test_missing_bar_partial(self):
        _,r=assemble_history(**BASE,fetcher=feeder(gap=(2024,2)),allow_incomplete=True)
        self.assertEqual(r["quality"]["estimated_missing_candles"],1)
    def test_duplicate_strict(self):
        with self.assertRaises(HistoryError):assemble_history(**BASE,fetcher=feeder(duplicate=(2024,2)))
    def test_reject_future(self):
        with self.assertRaises(HistoryError):
            assemble_history(symbol="BTCUSDT",timeframe="1d",start="2024-01-01T00:00:00Z",
                             as_of="2099-01-01T00:00:00Z",fetcher=feeder())
    def test_naive_date(self):
        with self.assertRaises(HistoryError):
            months_in_window("2024-01-01","2024-02-01T00:00:00Z")
    def test_bad_checksum(self):
        def f(*args):return fake_archive(2024,1),{"checksum_verified":False,"sha256":"bad"}
        with self.assertRaises(HistoryError):assemble_history(**BASE,fetcher=f)

    def test_month_start_close_comes_from_previous_open_month(self):
        opts = dict(BASE, start="2024-02-01T00:00:00Z", as_of="2024-02-01T00:00:00Z")
        frame, report = assemble_history(**opts, fetcher=feeder())
        self.assertEqual(len(frame), 1)
        self.assertTrue(report["boundary_complete"])
        self.assertEqual(report["archive_provenance"][0]["month"], 1)

    def test_checksum_metadata_cannot_attest_other_bytes(self):
        def fetch(*args):
            data, meta = feeder()(*args)
            return data, dict(meta, sha256="0" * 64)
        with self.assertRaisesRegex(HistoryError, "recorded checksum"):
            assemble_history(**BASE, fetcher=fetch)

    def test_missing_first_close_fails_even_with_regular_intervals(self):
        opts = dict(BASE, start="2024-02-17T00:00:00Z")
        _, report = assemble_history(**opts, fetcher=feeder(gap=(2024, 2)), allow_incomplete=True)
        self.assertEqual(report["quality"]["estimated_missing_candles"], 0)
        self.assertFalse(report["boundary_complete"])
        self.assertEqual(report["data_integrity"], "INCOMPLETE")

if __name__=="__main__":unittest.main()
