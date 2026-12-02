# ChatGPT integration (private preview)
The existing authenticated Vercel connector can invoke GET requests on the protected preview deployment:
- /api/preview/market?asset=stock&symbol=IBM&interval=1d
- /api/preview/research?asset=forex&symbol=EUR%2FUSD&mode=indicator&indicator=RSI&period=14
- /api/preview/research?asset=stock&symbol=IBM&mode=backtest&fast=5&slow=10&feeBps=10&slippageBps=5
- /api/preview/research?asset=stock&symbol=IBM&mode=walk-forward

These are read-only research operations; no strategy promotion or trades. GitHub remains the version-control channel with owner approval before production. The official GPT Actions integration and in-app OpenAI API remain NOT CONNECTED pending owner-authorized credentials and production identity. Do not publicly expose provider data. Free provider quotas apply.

The ChatGPT research workflow is: invoke deterministic endpoint; review sample, costs, metrics, limitations and validation; propose improvement; compare against baseline; obtain owner approval. Never report hypothetical results as actual.
