# Free indicative FX and gold feed
Biquote documents OHLC candles for XAUUSD and forex with native M1/M5/M15/M30/H1/H4/D1 intervals. Its terms permit use inside apps and research but prohibit public raw-feed redistribution or misrepresenting prices as exchange-official or guaranteed. Source is indicative broker/derivative data, not official exchange quotes. No key or signup; availability and history depth vary.
- https://biquote.io/terms.html
- https://biquote.io/swagger/index.html
The data route is protected by Vercel Authentication in the preview; the separate historical endpoint requires owner bearer authentication. Do not expose raw data publicly. No broker trading endpoints used. Open candles are excluded. Stocks/IDX never use this feed, and still require an appropriately licensed stock data provider.
