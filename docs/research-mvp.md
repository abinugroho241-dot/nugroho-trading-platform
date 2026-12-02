# NTP research MVP 0.3
Preview only. Vercel Authentication protects preview access. The preview market route is restricted to the feature branch and is disabled in production. Production data access requires an independent owner login before release.

Charting: Lightweight Charts v5. Attribution TradingView (https://www.tradingview.com/). Data: Alpha Vantage historical D1 compact. No fabricated data; no live trading.

Built-in indicator formulas are causal and deterministic. Some use explicitly documented variants: anchored VWAP across the observed sequence (not intraday session VWAP); unshifted Ichimoku components; fixed MACD 12/26/9 and SAR .02/.2. Forex volume unavailable. The user can author bounded JSON formula trees; arbitrary code is not executed. Local watchlist and formula versions are device-specific; cloud database persistence is pending.

Backtest supports explicit SMA crossover, long-only, next-open fills, fees/slippage, fractional quantities, mark-to-market equity. It is not yet a comprehensive multi-strategy engine. Holdout optimization selects on 70% and evaluates on 30%, not walk-forward. No automatic promotion. Synthetic unit-test fixtures are not market data.

API research endpoints: GET /api/research/indicators (registry); POST /api/research/evaluate (owner Bearer token required; deterministic indicator/backtest/optimization on historical data). ChatGPT can use these once a verified official integration is configured. No OpenAI API key or integration has been configured. Data access, licensing, secrets, authenticated production release, full market coverage, storage and broker trading remain separate gates.
