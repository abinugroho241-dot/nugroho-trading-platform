# Global market expansion (0.4.0)
Alpha Vantage: daily, weekly, monthly stock and forex; actual symbols and entitlements must be verified. Daily compact 100 candles, weekly/monthly cap 1000.
Twelve Data adapter: XAU/USD spot gold, IDX (XIDX) and other MIC-qualified exchanges; intraday M1/M5/M15/M30/M45/H1/H2/H4/H8 and D1/W1/MN1. Key not configured. Twelve Data lists XAU/USD in Commodity and IDX under XIDX. Its Indonesia exchange page marks Pro+ for individual plans and EOD availability. Do not assume all timeframes available at every exchange/plan.
- https://twelvedata.com/exchanges/XIDX
- https://twelvedata.com/exchanges/commodity
- https://support.twelvedata.com/en/articles/5656039-how-to-get-historical-prices
- https://www.alphavantage.co/documentation/
Historical chart: intraday UTC; daily/weekly/monthly exchange date. Raw provider OHLC, no synthetic bars, no real-time inference. Backtests remain daily until interval-aware evaluation is added. API key stored as Secret in preview; no paid plan activated.
