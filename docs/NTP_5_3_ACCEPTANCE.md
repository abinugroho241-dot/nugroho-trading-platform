# NTP 5.3 — Live connectivity acceptance and setup
## 2 December 2026 evidence
- Biquote previously returned 300 confirmed M1 bars; 9000 required by validated warm-up guard. No provider mixing.
- Dukascopy Node 1.50.0: 14-day XAUUSD M1 returned 0 bars; recent M1 returned 0. Direct BID daily raw requests for today, 1, 3, 7, 14 and 60 days ago each returned HTTP 429. Not a viable verified feed in this environment.
- Vercel preview environment contains no Resend or cloud monitor credentials. No production deployment or paid service authorized.
## Components
- scripts/ntp53-hfm-bridge.py: read-only logged-in Windows HFM MT5 bridge (requires actual MT5 account, symbol verification, Python and MetaTrader5 package). Writes last 12000 closed bars to an atomic local JSON file. No orders. UTC timestamps and broker price scale must be verified against MT5 before activation.
- scripts/ntp53-monitor.mjs: owner-controlled persistent host, file-backed state, strict source isolation, browser-independent polling, status endpoint bound to loopback. Deploy behind authenticated HTTPS reverse proxy. Use supervisor on always-on host. No live hosting enabled by these commits.
- lib/alerts/cloud-core.mjs: existing frozen ESE replay, fresh-only durable outbox, Resend idempotency. Acceptance means API accepted, not inbox receipt.
- Alerts Center: cloud status and separate cloud-feed chart, Biquote chart retained; no chart mixing.
## Required host configuration (secrets must be installed directly, never shared in chat or committed)
NTP_FEED_FILE (shared absolute file path), NTP_FEED_PROVIDER=hfm-mt5, NTP_MT5_SYMBOL (actual HFM symbol), NTP_MONITOR_STATE (private durable storage), NTP_MONITOR_TOKEN (random 32+ chars), optional NTP_MONITOR_PORT=8787, RESEND_API_KEY, NTP_ALERT_EMAIL, NTP_ALERT_FROM (verified sender). Run the bridge and monitor under supervision. For preview only configure NTP_MONITOR_STATUS_URL=https://your-monitor-host/status and NTP_MONITOR_TOKEN. Do not expose port 8787 directly. Do not start with unverified feed.
## Acceptance gates
1. Confirm >=9000 same-source closed M1 and >=150 elapsed H1 buckets, valid current timestamps, broker session/gap behavior; first state flat.
2. Observe actual fresh ESE event, verify against same-feed reference; only historical/synthetic regression tested so far.
3. Confirm actual Entry/TP/SL on chart from matching feed.
4. Verify real Resend acceptance and inbox receipt. Existing Gmail test is separate.
5. Confirm owner host remains active with laptop off, restart durability, market closure/reconnect behavior. Gap/revision guard can block on legitimate closures; calendar-aware recovery remains an unresolved acceptance gate. No cloud host configured.
6. Run all build, unit and live integration checks. Do not call LIVE SIGNAL READY until all six actual gates pass.
