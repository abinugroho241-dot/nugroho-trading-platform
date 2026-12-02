import { getAlphaVantageHistory, parseQuery } from "../lib/market/alpha-vantage.ts";

if (process.env.VERCEL_ENV !== "preview" || !process.env.ALPHA_VANTAGE_API_KEY) {
  console.log("MARKET_SMOKE: SKIPPED (preview provider not configured)");
} else {
  const key = process.env.ALPHA_VANTAGE_API_KEY;
  const cases = [["forex", "EUR/USD"]];
  let failed = false;
  for (const [asset, symbol] of cases) {
    try {
      const series = await getAlphaVantageHistory(parseQuery(asset, symbol, "1d"), key);
      console.log("MARKET_SMOKE: PASS asset=" + asset + " observations=" + series.candles.length);
    } catch (error) {
      const safe = ["PROVIDER_ENTITLEMENT_REQUIRED","PROVIDER_LIMIT","PROVIDER_KEY_REJECTED","PROVIDER_UNAVAILABLE","PROVIDER_REJECTED","INVALID_PROVIDER_RESPONSE","INVALID_CANDLE","INVALID_DATE","EMPTY_SERIES"];
      const code = error instanceof Error && safe.includes(error.message) ? error.message : "UPSTREAM_FAILURE";
      console.error("MARKET_SMOKE: FAIL asset=" + asset + " code=" + code);
      failed = true;
    }
  }
  if (failed) process.exitCode = 1;
}
