"""Independent, research-only OHLCV data engine."""
from .data import DataQualityError, load_ohlcv, rolling_coverage
__all__ = ['DataQualityError', 'load_ohlcv', 'rolling_coverage']
