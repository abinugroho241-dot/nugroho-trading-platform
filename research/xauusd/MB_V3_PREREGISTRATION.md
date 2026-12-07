# Ruang 03 — market behavior preregistration V3.0 (2026-12-07)
Base HEAD: 8f057ac22f15ad4e2c612d08c01ee45b84268aea. Status: hypotheses only; no new market backtest, no release.
## Independent audit of committed dashboard
Source: artifacts/quant_v2/dashboard.csv at base HEAD. 345 distinct keys, 110 excess identical numeric summary tuples (not proof of trade-level duplicates). All OOS net <= 0. Max full-sample WR 30.487805%, PF 0.410943; best full-sample net -33.129167 USD. Max signal WR 58.860759%; 165 rows have positive signal mean, not independent signals. No gross P&L or trade-level costs in this CSV; causal attribution to costs, side, stops, or execution remains unverified.
```json
{
  "n": 345,
  "groups": [
    {
      "g": "QT01",
      "n": 90,
      "wr": 22.404372,
      "pf": 0.302417,
      "dd": 36.319833,
      "oos": -1.17,
      "signal": 49.568146
    },
    {
      "g": "QT02",
      "n": 30,
      "wr": 22.404372,
      "pf": 0.302417,
      "dd": 37.238425,
      "oos": -10.29,
      "signal": 51.273259
    },
    {
      "g": "QT03",
      "n": 120,
      "wr": 21.611722,
      "pf": 0.356298,
      "dd": 52.888944,
      "oos": -10.29,
      "signal": 51.702659
    },
    {
      "g": "QT04",
      "n": 15,
      "wr": 21.052632,
      "pf": 0.232861,
      "dd": 66.687778,
      "oos": -166.523583,
      "signal": 49.724361
    },
    {
      "g": "QT05",
      "n": 30,
      "wr": 15.064935,
      "pf": 0.197077,
      "dd": 74.100617,
      "oos": -2.34,
      "signal": 51.38085
    },
    {
      "g": "QT06",
      "n": 45,
      "wr": 30.487805,
      "pf": 0.410943,
      "dd": 13.87863,
      "oos": 0,
      "signal": 58.860759
    },
    {
      "g": "baseline",
      "n": 15,
      "wr": 16.461916,
      "pf": 0.167659,
      "dd": 77.192359,
      "oos": -1.17,
      "signal": 49.1776
    }
  ],
  "duplicates": 110,
  "netMax": -33.129167,
  "oosMax": 0,
  "wrMax": 30.487805,
  "ddMin": 13.87863,
  "signalMax": 58.860759,
  "positiveSignalMean": 165
}
```
## Literature evidence
- Moskowitz, Ooi, Pedersen (2012), Time series momentum, DOI 10.1016/j.jfineco.2011.11.003, diversified futures 1985–2009, monthly persistence; not scalping evidence.
- Batten, Lucey, McGroarty, Peat, Urquhart (2018), Does intraday technical trading have predictive power in precious metal markets?, DOI 10.1016/j.intfin.2017.06.005; some parameter variants predictive, standard rules not predictive; exact period and execution metrics not verified here.
- Wang, Liu, Huang (2019), Identification of the daily seasonality in gold returns and volatilities, DOI 10.1016/j.resourpol.2018.05.004, 2003–2017, dummy GARCH; volatility seasonality is not proof of directional alpha.
- Jin (2022), Performance of intraday technical trading in China’s gold market, DOI 10.1016/j.intfin.2021.101481, M5 Shanghai futures 2018–2021; negative after costs/data-snooping. No verified trade count, WR or PF for any of these studies in this review.
## Preregistered candidate rules (research only)
All signals evaluated at completed candle t; enter next available open; no same-close fill. M5 execution, H1/M15 completed bars only. ATR(14) using past completed M5 true ranges. Session windows local IANA timezone: Tokyo 09–15, London 08–11, New York 08–11; reject incomplete session data.
| ID | Rule | Comparator |
|---|---|---|
| MB01 | After completed Tokyo range, first M5 breach of high/low with close back inside, opposite direction | same-session matched random |
| MB02 | London first M5 break of prior completed Tokyo high/low then close inside within 3 completed bars | continuation |
| MB03 | NY first completed 15-minute opening range break on M5 close, direction of breach | opposite direction |
| MB04 | Prior 20 M5 bars range / ATR below expanding training-only 20th percentile; first close outside prior range | unconditional breakout |
| MB05 | M5 true range > 2 times prior ATR14; close in outer 25% of bar; direction of displacement | reverse |
| MB06 | Completed H1 EMA20 > EMA50 (reverse for sell); M15 close crosses back above EMA20 after below (mirror sell); next M5 open | no trend filter |
| MB07 | M5 zscore of close versus prior 20 closes crosses back inside +/-2; fade excursion | momentum |
| MB08 | Apply MB03 only if H1 ADX14 >=25, MB07 only if <=20; thresholds fixed before results | unfiltered |
| MB09 | Stratify identical event rules by side and matched volatility/session; no direction chosen on test | paired difference |
| MB10 | Train-only selection between MB01–MB08 with fixed tie-break by ID, freeze in each forward fold; abstain if none passes | static baseline |
Common exit candidates: ATR multiples 1, 2; RR 1.5, 2; event horizon 3/6/12 M5 bars for behavior diagnostics, separate from stop/target simulation. Explicitly reject insufficient lot/margin; risk 0.25/0.5/1%, capital 100/250/500/1000; broker costs must be verified or labeled hypothetical. Gap conservative, SL first if ambiguous. No use of zero spread as observed ask.
## Validation
First measure conditional forward signed returns, MFE/MAE, paired time/session/volatility baseline, then block bootstrap by day and Holm correction across all event/horizon variants. No rank until OOS minimum gates pass. Use canonical sorted JSON SHA256 of strategy version, dataset checksum, time frame, parameters, capital, risk, cost, engine version, seed; compare against central registry before execution. No fingerprint for unavailable dataset. Preserve negative outcomes. No untouched holdout established for 2006–2025.
## Blocker
Sepaul archive starts 2021, publisher CC BY 4.0 but anonymous broker provenance and historical ask/spread unresolved; NTP reference replay is exploratory. Full 2006–2025 rights-cleared independently reproducible source not established. No 20-year graphs or results fabricated. Direct local git clone requires authentication. Use existing CI only when no paid usage and dataset eligible.
