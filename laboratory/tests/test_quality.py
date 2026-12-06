import unittest
import pandas as pd
from trading_lab.quality import analyze_quality, dataset_sha256, normalize_timeframe, normalize_market, normalize_symbol, QualityError

def frame(times, close=None, volume=None):
    n=len(times); close=close or [100]*n
    volume=volume if volume is not None else [1]*n
    return pd.DataFrame({'timestamp':pd.to_datetime(times,utc=True),'open':close,
      'high':[v+2 for v in close],'low':[v-2 for v in close],
      'close':close,'volume':volume})

class QualityTests(unittest.TestCase):
    def test_normalization(self):
        self.assertEqual(normalize_timeframe('M15'),'15m')
        self.assertEqual(normalize_timeframe('60m'),'1h')
        self.assertEqual(normalize_symbol('btc/usdt'),'BTCUSDT')
        self.assertEqual(normalize_market('FX'),'forex')
    def test_unknown_timeframe(self):
        with self.assertRaises(QualityError): normalize_timeframe('7minutes')
    def test_crypto_gap(self):
        d=frame(['2025-01-01T00:00:00Z','2025-01-01T00:05:00Z','2025-01-01T00:20:00Z'])
        r=analyze_quality(d,timeframe='5m',market='crypto',continuous=True)
        self.assertEqual(r['estimated_missing_candles'],2)
        self.assertEqual(r['long_intervals'],1)
    def test_weekend_is_not_missing_data_claim(self):
        d=frame(['2025-01-03T16:00:00Z','2025-01-06T16:00:00Z'])
        r=analyze_quality(d,timeframe='1d',market='stocks')
        self.assertIsNone(r['estimated_missing_candles'])
    def test_outliers_are_not_deleted(self):
        d=frame(['2025-01-01T00:00:00Z','2025-01-02T00:00:00Z'],close=[100,200])
        r=analyze_quality(d,timeframe='1d',market='crypto',continuous=True)
        self.assertEqual(r['suspicious_close_jumps'],1)
        self.assertEqual(len(d),2)
    def test_hash_changes_with_values(self):
        d=frame(['2025-01-01T00:00:00Z','2025-01-02T00:00:00Z'])
        e=d.copy();e.loc[0,'close']=102
        self.assertNotEqual(dataset_sha256(d),dataset_sha256(e))
        self.assertEqual(dataset_sha256(d),dataset_sha256(d.copy()))
    def test_reject_session_as_continuous(self):
        with self.assertRaises(QualityError):
            analyze_quality(frame(['2025-01-01T00:00:00Z']),timeframe='1d',market='stocks',continuous=True)
    def test_missing_volume(self):
        r=analyze_quality(frame(['2025-01-01T00:00:00Z'],volume=[None]),timeframe='1d',market='crypto',continuous=True)
        self.assertTrue(any('Volume missing' in w for w in r['warnings']))
    def test_weekly_boundary_warning(self):
        d=frame(['2025-01-06T00:00:00Z','2025-01-13T00:00:00Z'])
        r=analyze_quality(d,timeframe='1w',market='crypto',continuous=True)
        self.assertTrue(any('Weekly boundary' in w for w in r['warnings']))
if __name__=='__main__': unittest.main()
