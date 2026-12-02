# NTP 5.0 — Master Implementation Plan

Scope: professional UI/UX preview, not live order execution or live signal activation.
Baseline: 01f43250813321ba346524cdbe524b2d13892223.
Do not remove the original Market & Chart, change the ESE model, mix price feeds, or claim a successful email delivery from NTP without evidence.

| Priority | Area | Implementation / acceptance |
|---|---|---|
| P0 | Home | Original interactive chart remains default; all previous menus reachable |
| P0 | Integrity | ESE engine, Pine source, workers, data API and strategy unchanged |
| P1 | Shell | Compact header, collapsible navigation, dark/light theme, responsive inspector |
| P1 | Chart | Larger chart, OHLC, actual price and change versus prior candle, original crosshair/zoom/fullscreen and position drawing controls |
| P1 | Watchlist | Favorite symbols, selected instrument highlight, actual loaded quote only; unknown prices shown as unavailable |
| P1 | Indicators | Active indicator controls; native ESE historical analysis remains accessible |
| P2 | ESE | Shared terminal palette, historical TP/SL/entry graphics, existing simulation inputs and reports |
| P2 | Backtest & Pine | Unified visual hierarchy; preserve existing logic and controls |
| P2 | Alerts | Read server configuration status; do not represent Gmail connector tests as server email delivery |
| P0 | Verification | Regression tests, TypeScript/build, root and ESE endpoint smoke; manual browser visual check if available |

Implementation sequence: shell -> chart -> ESE -> analytics/alert visual polish -> regression build -> preview verification.
Out of scope: cloud live alert worker, 24/7 monitoring, provider expansion, multi-symbol quote subscriptions, additional drawing types, production release.
