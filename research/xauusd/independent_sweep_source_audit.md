# Third-party liquidity sweep source audit

Source: https://github.com/ikeawesom/xauusd-backtest (MIT; independent developer, not peer reviewed).

The reported M15 71.17% win rate is not reliable as proof of profitability. In `TradeSimulation.py`, the code marks a bullish trade as WIN when a subsequent open is greater than the swept price, rather than greater than the actual entry. For example, swept price 100, long entry 102, subsequent open 101: the code labels WIN even though the gross P&L is -1 per ounce. The bearish case is symmetric. `ExtractTrades.py` also computes each bar change as open minus close and declares bullish bias when their sum is nonnegative; this does not implement the README's previous-day close-above-open definition. The website explicitly excludes transaction costs. Code inspection only; the headline statistic was not reproduced, and no claim is made that every recorded WIN is incorrect.

Verdict: INCONCLUSIVE as published profitability evidence; reject its reported win-rate statistic as a selection criterion until independently corrected and revalidated. Do not treat our independent M5 PRIOR_DAY_SWEEP baseline as an exact replication.
