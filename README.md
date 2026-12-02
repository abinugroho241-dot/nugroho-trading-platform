# Nugroho Trading Platform (NTP 3.0)

Personal cloud research platform using Next.js 16, TypeScript, TradingView Lightweight Charts and Web Workers. Only ChatGPT/OpenAI may be used as an AI service. **No live broker execution is enabled.**

## Verified results — December 1, 2026

- **PASS:** Vercel Preview deployment (GitHub branch `feature/market-data-engine`).
- **PASS (user observation):** XAU/USD M1 chart and indicative Biquote live candle updates.
- **PASS (automated cloud integration test):** genuine 2025 XAU/USD M1 archive loaded from Sepaul Research, **353,132 candles** from `2025-01-01T23:05:00Z` through `2025-12-31T21:57:00Z`, covering ~364 calendar days (not every minute trades because of market closure).
- **PASS (automated cloud calculation):** SMA 5/10 baseline backtest on 353,132 observations, with next-bar-open fills, nominal fee 10bps and slippage 5bps. The example lost essentially all initial capital (19,667 closed trades), emphasizing that test throughput is **not evidence of profitability**. These assumptions are illustrative, not a calibrated execution model.
- **PASS (build):** TypeScript and Vercel build plus synthetic fixtures for archive validation and CSV joining.
- **IMPLEMENTED:** Automatic load of 2025 annual M1 archive at Preview dashboard opening; local IndexedDB cache and up to 2,500-candle chart navigation windows. Direct browser cross-origin download should be verified separately in the target browser, even after the server-side annual dataset check passed.
- **IMPLEMENTED:** CSV historical ingestion for 1–36 files (600,000 combined rows), timestamp/overlap validation, backtesting all loaded candles, audit of possible missing intraday slots, and JSON report export.
- **BLOCKED (retained for diagnostics only):** Direct Dukascopy historical API on Vercel returns HTTP 202/WAF challenge. NTP does not bypass it or fabricate data.
- **NOT CONNECTED:** Licensed real-time IDX/global instruments across all markets; broker/live trading; paid provider access.

## Market-data licensing and provenance

The automatic M1 yearly archive is credited to:
**Sepaul Research — Empirical Market Datasets**,
https://github.com/sepaulresearch/market-datasets,
license **Creative Commons Attribution 4.0**.

The dataset uses an aggregated OTC CFD broker feed, not centrally traded gold prices. Treat it as indicative research data. Its spread, tick volume and commission require separate treatment in backtesting. The downloadable ZIP covers 2021–2026-10; dashboard yearly research is restricted to fully archived 2021–2025 calendar years. The source is downloaded unmodified; prices are not synthesized.

## Components

- `lib/market/sepaul-archive.ts` — ZIP extraction, UTC normalization, source integrity checks, year filtering
- `app/components/archive.worker.ts` — browser-side download/processing for 46 MB archive
- `app/api/preview/research/archive/check` — server-side verification of original archive and full-year baseline backtest
- `lib/market/history-audit.ts` — observation and intraday-gap diagnostic (not an official session calendar)
- `lib/market/history-merge.ts` — validated multi-file CSV ingest
- `app/components/workspace.tsx` — annual research, historical navigation, strategy controls

## Development

Use `npm install`, `npm test`, `npm run typecheck`, `npm run build` on cloud/CI. No local Python required.

Keep secrets outside the repository. Production changes require owner authorization and rollback. The entire platform is designed for simulations and research only.

## NTP 3.0 — Terminal UI and Indicator Backtest (December 1, 2026)

- **Chart time:** timezone formatter (WIB / UTC / America/New_York) for x-axis, crosshair and latest-candle timestamp. Source timestamps are not shifted; daily candles preserve their calendar date.
- **Full screen:** native Fullscreen API on the main chart, zoom buttons (+/−), interactive pan and wheel zoom. User gesture and browser support required.
- **Internationalization:** Indonesian / English selection for main navigation, market-chart controls, indicator settings and backtest workflows. Further translation of secondary labs remains a separate localization task.
- **Manual watchlist only:** new `ntp-starred-v2` browser storage starts empty; star/unstar the active symbol. Preloaded priority markets and sidebar currency lists removed. Legacy preset watchlist is not carried into the new starred list.
- **Compact professional dashboard:** visible chart and instrument toolbar; detailed provider/CSV/history notes moved to an expandable data panel.
- **Indicator strategy backtesting:** six explicit rules: SMA_CROSS, EMA_CROSS, RSI_REVERSAL, MACD_CROSS, BB_REVERSION, SUPERTREND_FLIP. Signals use a closed candle and orders simulate at the **next** candle open. Backtesting is enabled on available M1 and other intervals; fee, spread, slippage, position size, stop loss and take profit are configurable. This is not execution of arbitrary Pine scripts and does not guarantee profits.
- **Verification:** build/tests and TypeScript pass on Vercel Preview. On 353,132 real archived XAU/USD M1 bars (2025), server-side indicator backtests for EMA, RSI, MACD, Bollinger and Supertrend returned PASS. Such results are research simulations with imperfect cost assumptions, *not* validated trading strategies. Native browser Fullscreen UI and star interactions have not been independently browser-click tested by the assistant.
- **Deferred:** Pine Script compatibility revisions are deliberately paused; no claim of complete Pine v6 or Pine Strategy execution.

## NTP 3.0 — Live candle clock and TradingView-style Pine settings (December 1, 2026)

### Delivered in branch `feature/market-data-engine`

- Live price marker now contains a second-by-second **countdown to the current candle close**, beside the live price on the right of the candlestick chart. It uses tick status, UTC candle start and the selected timeframe. The counter shows stale/unavailable when the feed has not provided a fresh tick; it is not a substitute for a licensed real-time feed.
- Pine settings modal modeled on a familiar trading-terminal workflow: **Input**, **Properti**, **Corak**, **Visibilitas**. Inputs with names, values and groups are parsed from `input.int`, `input.float`, `input.bool`, `input.string` and `input.color`; strategy properties can be modified in the original source. Chart line styles and visibility are editable.
- Extended *experimental* Pine v5/v6 execution uses `@quanttrade/pinescript`, MIT-licensed upstream project `akquant/pinescript` pinned to Git tag `v1.0.0`. The independent engine handles a broader set of indicators and strategy scripts than the original NTP subset. It compiles/runs against actual chart candles inside a bounded browser Worker and returns plots, BUY/SELL markers, and strategy performance *only when the script actually executes successfully*. `strategy()` acceptance is not universal; complex functionality (e.g. certain session semantics, cross-symbol requests, drawing collections, orders, vendor-specific behavior) can still fail. No proprietary TradingView engine or TradingView user account is embedded.
- **Safety and limits**: at most 200,000 script characters, 5,000 historical bars per experimental Pine Worker run, and a 15-second worker timeout. The legacy NTP indicator rule backtester remains independent of Pine execution. This is for research, not automatic live orders.
- **Licensing**: QuantTrade MIT license applies to the upstream runtime; retain upstream license attribution for distributions. LuxAlgo/PineTS uses AGPL-3.0 and was **not** installed because obligations differ. See upstream repositories for license text.
- **Verification**: before browser UI wiring, Vercel Preview integration tests passed basic Pine strategy compilation/execution on synthetic candles and countdown unit tests. The *combined* latest UI changes have **not** been built or browser-tested because the Vercel Hobby team reached its rolling deployment quota. GitHub commits are saved; do not assert the existing Preview already contains these changes until a subsequent deployment is READY.
- **Required follow-up validation**: after deployment access is restored, run `npm test` and `npm run build` on the latest commit, then test browser price-axis countdown, indicator modal, and a real source Pine strategy. Compare execution against TradingView using matched OHLCV, timezone, spread, commission, bar-close and order-fill assumptions. Any mismatches must be reported, never presented as verified parity.

## Price-accurate TP/SL drawing and low-latency candles

- **Draggable trade drawing:** enlarged mouse/touch handles for ENTRY, TP and SL on the actual Lightweight Charts price coordinate system. Entry can be set via drag, click-to-place, or exact manual numeric entry. Moving Entry carries the target and stop by the same absolute price distance; moving TP or SL independently validates the selected long/short side. No broker orders are issued.
- **Compact control bar:** advanced numeric controls collapse so the chart remains visible while drawing.
- **Live stream responsiveness:** direct Biquote SignalR is preferred; same-second *price changes* are no longer discarded; ticks for the newest downloaded candle update the same M1 candle instead of waiting for the next minute. HTTP fallback targets about one request/second only when streaming is silent, with adaptive backoff for service failures/rate limiting.
- **Client rendering:** chart update runs before browser paint and updates only the active OHLC bar; heavy historical archive is no longer downloaded automatically on normal startup. Default loads live XAU/USD M1. One-year history remains available on demand or via `?autoHistory=on`.
- **Data caveat:** rendering optimizations cannot remove provider-side quote delays, network transit time, stale markets or browser tab throttling. Displayed quote age depends on source timestamp and local computer clock and is not certified exchange latency.
- **Tests:** add unit cases for precision drawing, intraminute tick reconciliation, and a Chromium drag/click interaction; review latest GitHub Actions status before declaring the entire feature verified. Vercel Preview publication also requires a successful deployment of the latest commit.

## Indicator library and persistent workspace (2026-12-02)
- Save native indicator presets and Pine scripts with parameter/style settings into the local browser library. Older saved Pine versions migrate on the same browser origin. Saved formulas, all 16 built-in indicators, saved Pine and active Pine are available in Backtesting.
- Non-strategy indicators require an explicit crossing rule (price crossing selected numeric plot, or numeric plot crossing threshold; optional inversion). The indicator simulator applies selected direction, costs, position allocation and stop/target rules at the next bar open. Native Pine strategies execute their own source via the experimental runtime, not substituted indicator rules.
- Native indicator rules can use the full selected dataset; Pine subset numeric indicators can also use the full dataset. Complex Pine and native strategy execution remain limited to 5,000 bars per run; the backtest explicitly refuses larger ranges rather than silently slicing. Missing volume data is rejected for OBV/VWAP. Native Pine broker semantics, including close fills and capital properties, are not certified equivalent to TradingView.
- Restore workspace configuration, selected tab, theme, asset, timeframe, indicator visibility/inputs, chart logical range, history offset and backtesting inputs from localStorage; historical OHLCV dataset is restored from IndexedDB when available. Live market data is refreshed. Browser fullscreen, live connection state and prior backtest results are not persisted. Use the stable branch Preview origin for browser storage across releases. Different deployment hostnames do not automatically share storage.
- Pine compatibility: explicit timestamp strings with numeric timezone offsets become equivalent epoch-millisecond literals for runtime only; time and fixed-interval time_close are aligned to milliseconds; historical strategy.position_size references are tracked as a series. Input.time, group constants and duplicate display titles are handled; original editor source is retained. Runtime warnings disclose unsupported TradingView execution semantics and reported per-bar errors. User's full strategy is not committed to public repository and is not certified against identical TradingView data.

## Signal Validation Engine
Backtesting includes a local-browser strict reference audit: upload matching TradingView OHLC and complete actual List of Trades CSV. NTP runs its own Pine strategy on the uploaded data. Exact timestamp/direction/price matching counts missing, extra and price mismatches; no empty-reference or warning-bearing Zero Miss status. User attests matching settings and coverage. Scope is historical fills only (not unfilled stop/target levels, live parity or proprietary engine certification). 5,000-bar runtime bound; no silent truncation of audit signals. Files remain local to browser. English CSV or canonical time,action,price supported.

## NTP 4.0 — Historical Storage Preview 1
Backup branch `backup/ntp-3.0-zero-miss` pins the previous working preview. Historical Storage stores provider-confirmed data in daily IndexedDB chunks and a catalog with counts and coverage. Identity isolates provider, asset, symbol, exchange, timeframe and imported dataset/year; immutable archive conflicts abort atomic writes. Up to 600,000 bars per archive load; 10,000 live bars in memory, older confirmed bars retained on disk. No automatic cloud provisioning or subscription. No collection while the browser is closed; storage quota and provider history remain limitations. Historical dataset and live feed must not be mixed or treated as identical OANDA inputs. Pine runtime remains capped at 5,000 and chart window at 2,500. Prioritize XAU/USD, forex, US stocks; IDX deferred. Synthetic unit fixtures test 600,000 rows, not live market data.

## HFM Premium XAU/USD cost evaluation
Saved Pine backtesting offers an explicit lot override for strategies using lotSize * 100 and qty=tradeQty. HFM published minimum spread USD 0.32/ounce, 100 oz/lot, 0.01 step, 60 lots maximum. Fixed-fill cost sensitivity subtracts spread once, slippage/commission twice, and optional UTC-date overnight proxy. The complete closed-trade ledger is separate from chart drawing limits. Does not model HFM bid/ask fills, leverage, margin, stop-out, swap calendar or historical variable spread. No changes to saved Pine or live orders. Other instruments require verified separate specifications. Sources: https://www.hfm.com/int/id/trading-instruments/single-product?symbol=XAUUSD and https://www.hfm.com/int/en/trading-accounts/premium-account .
