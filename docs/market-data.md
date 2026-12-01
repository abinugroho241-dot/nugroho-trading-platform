# Market Data Engine — Phase 5A

Initial provider: Alpha Vantage, using official daily stock and FX endpoints. Only 1d end-of-day history and compact output are supported. Stock symbols use provider naming. Exchange coverage, entitlements, full history, intraday data, corporate actions and real-time availability remain unverified.

- GET /api/market/status — configuration status, never a claim of live connectivity.
- GET /api/market/historical?asset=stock&symbol=IBM&interval=1d
- GET /api/market/historical?asset=forex&symbol=EUR%2FUSD&interval=1d

Historical access requires an owner Bearer token (minimum 32 characters, random) in the Authorization header. Keep it server-side or use an authorized API client. Never put it in browser JavaScript. API key and token must be stored as Vercel secrets. Do not enable public chart access until private user authentication has been implemented. No market data is generated or substituted. Test fixtures are synthetic and only used in unit tests.

Official documentation: https://www.alphavantage.co/documentation/
Licensing and rate limits: https://www.alphavantage.co/support/

Before production: verify provider connection with the owner's credentials, confirm data usage terms and validate response freshness. Additional source adapters, caching and provider-specific coverage are subsequent work.
