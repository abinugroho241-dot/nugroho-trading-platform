import { getAlphaVantageHistory, parseQuery } from "../lib/market/alpha-vantage.ts";

if (process.env.VERCEL_ENV !== "preview" || !process.env.ALPHA_VANTAGE_API_KEY) {
  console.log("MARKET_SMOKE: SKIPPED (preview provider not configured)");
} else {
  const key = process.env.ALPHA_VANTAGE_API_KEY;
  const cases = [["stock", "IBM"], ["forex", "EUR/USD"]];
  let failed = false;
  for (const [asset, symbol] of cases) {
    try {
      const series = await getAlphaVantageHistory(parseQuery(asset, symbol, "1d"), key);
      console.log("MARKET_SMOKE: PASS asset=" + asset + " observations=" + series.candles.length);
    } catch {
      console.error("MARKET_SMOKE: FAIL asset=" + asset + " (provider rejected, unavailable, or invalid response)");
      failed = true;
    }
  }
  if (failed) process.exitCode = 1;
}
