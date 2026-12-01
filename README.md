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
