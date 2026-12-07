"""Conservative, source-neutral OHLCV checks; never synthesize missing candles."""
import hashlib
import re
import pandas as pd

TIMEFRAMES = {'1m':'1min','3m':'3min','5m':'5min','15m':'15min','30m':'30min',
              '1h':'1h','4h':'4h','1d':'1D','1w':'7D'}
ALIASES = {'m1':'1m','m3':'3m','m5':'5m','m15':'15m','m30':'30m',
           'h1':'1h','h4':'4h','d1':'1d','w1':'1w','60m':'1h','240m':'4h',
           '1min':'1m','3min':'3m','5min':'5m','15min':'15m','30min':'30m',
           '1hour':'1h','4hour':'4h','daily':'1d','weekly':'1w'}

class QualityError(ValueError):
    pass

def normalize_timeframe(value: str) -> str:
    v = str(value).strip().lower().replace(' ','')
    v = ALIASES.get(v,v)
    if v not in TIMEFRAMES:
        raise QualityError('Unsupported timeframe: '+str(value))
    return v

def normalize_symbol(value: str) -> str:
    v = str(value).strip().upper().replace('/','').replace('-','').replace('_','')
    if not re.fullmatch(r'[A-Z0-9.]{2,30}', v):
        raise QualityError('Invalid symbol')
    return v

def normalize_market(value: str) -> str:
    v = str(value).strip().lower().replace(' ','_')
    aliases={'cryptocurrency':'crypto','equities':'stocks','stock':'stocks',
             'fx':'forex','indices':'index'}
    v=aliases.get(v,v)
    if v not in {'forex','crypto','stocks','index','futures','etf',
                 'commodities','gold','silver','synthetic_test_only'}:
        raise QualityError('Unsupported market: '+str(value))
    return v

def dataset_sha256(df: pd.DataFrame) -> str:
    columns=['timestamp','open','high','low','close','volume']
    if not set(columns).issubset(df.columns):
        raise QualityError('Missing OHLCV columns for hashing')
    copy=df.loc[:,columns].copy()
    copy['timestamp']=pd.to_datetime(copy.timestamp,utc=True).dt.strftime('%Y-%m-%dT%H:%M:%S.%fZ')
    for col in columns[1:]:
        copy[col]=pd.to_numeric(copy[col],errors='raise').astype('Float64')
    return hashlib.sha256(copy.to_json(orient='records',double_precision=15).encode()).hexdigest()

def analyze_quality(df: pd.DataFrame, *, timeframe: str, market: str,
                    continuous: bool=False, jump_threshold: float=0.25,
                    max_gap_examples: int=5) -> dict:
    """Exact gap counts only when explicitly assuming 24/7 feed, not exchange sessions."""
    tf=normalize_timeframe(timeframe); mkt=normalize_market(market)
    if continuous and mkt not in ('crypto','synthetic_test_only'):
        raise QualityError('24/7 assumption only supported for crypto or synthetic test data')
    if not 0 < jump_threshold < 10: raise QualityError('Invalid jump threshold')
    if df.empty: raise QualityError('Empty dataframe')
    t=pd.to_datetime(df.timestamp,utc=True,errors='raise')
    if t.isna().any() or t.duplicated().any() or not t.is_monotonic_increasing:
        raise QualityError('Invalid/duplicate/unsorted timestamps')
    expected=pd.Timedelta(TIMEFRAMES[tf])
    diffs=t.diff().dropna()
    offgrid=int((diffs % expected != pd.Timedelta(0)).sum())
    big=diffs[diffs>expected]
    missing=int(((big//expected)-1).clip(lower=0).sum()) if continuous else None
    jumps=int((pd.to_numeric(df.close,errors='raise').pct_change().abs()>jump_threshold).sum())
    warnings=[]
    if offgrid: warnings.append(f'{offgrid} irregular timestamp intervals')
    if len(big):
        if continuous: warnings.append(f'{missing} 24/7 candles missing according to spacing')
        else: warnings.append(f'{len(big)} long intervals; session closure vs data gap unresolved')
    if jumps: warnings.append(f'{jumps} unusual close-to-close jumps; review, not deleted')
    if pd.to_numeric(df.volume,errors='coerce').isna().any():
        warnings.append('Volume missing; do not use for volume-dependent strategy')
    if tf=='1w': warnings.append('Weekly boundary not calendar-certified')
    if not continuous: warnings.append('Exchange/session calendar missing; cannot certify missing-bar count')
    return {'schema_version':'0.3.0','market':mkt,'timeframe':tf,
            'continuous_24_7_assumed':bool(continuous),'rows':len(df),
            'dataset_sha256':dataset_sha256(df),'irregular_intervals':offgrid,
            'long_intervals':len(big),'estimated_missing_candles':missing,
            'close_jump_threshold':jump_threshold,'suspicious_close_jumps':jumps,
            'long_interval_examples_utc':[x.isoformat() for x in t.loc[big.index].head(max_gap_examples)],
            'warnings':warnings,
            'quality_verdict':'REVIEW_REQUIRED' if warnings else 'PRELIMINARY_PASS',
            'note':'Preliminary checks do not certify provenance, exchange calendar or price accuracy'}
