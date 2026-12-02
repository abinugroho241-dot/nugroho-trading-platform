import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeAlphaVantage, parseQuery, getAlphaVantageHistory } from "../lib/market/alpha-vantage.ts";
import { authorized } from "../lib/market/access.ts";

const stock = parseQuery("stock", "IBM", "1d");
const forex = parseQuery("forex", "EUR/USD", "1d");
// Synthetic test fixtures only; never returned as live or historical market data.
const row = { "1. open": "10", "2. high": "12", "3. low": "9", "4. close": "11", "5. volume": "123" };
test("normalize and sort stock fixtures", () => {
  const data = normalizeAlphaVantage({ "Time Series (Daily)": {"2025-01-03": row, "2025-01-02": row} }, stock);
  assert.deepEqual(data.candles.map(c=>c.date), ["2025-01-02","2025-01-03"]);
  assert.equal(data.candles[0].volume, 123);
});
test("forex volume remains null", () => assert.equal(normalizeAlphaVantage({"Time Series FX (Daily)": {"2025-01-02": row}}, forex).candles[0].volume, null));
test("reject invalid query and broken provider data", () => {
  assert.throws(() => parseQuery("forex","EUR/USD","1h"));
  assert.throws(() => parseQuery("stock","https://example.com", "1d"));
  assert.throws(() => normalizeAlphaVantage({"Time Series (Daily)": {"2025-01-02": {...row,"2. high":"4"}}},stock));
  assert.throws(() => normalizeAlphaVantage({Note:"quota"},stock), /PROVIDER_LIMIT/);
});
test("owner access fails closed", () => {
  const key = "test-only-example-32-character-token";
  assert.equal(authorized("Bearer " + key,key),true);
  assert.equal(authorized("Bearer wrong",key),false);
  assert.equal(authorized(null,key),false);
  assert.equal(authorized("Bearer short","short"),false);
});
test("provider request uses stock endpoint and no fabricated data", async () => {
  const mock = async (url) => {const u = new URL(url); assert.equal(u.hostname,"www.alphavantage.co"); assert.equal(u.searchParams.get("function"),"TIME_SERIES_DAILY"); return Response.json({"Time Series (Daily)": {"2025-01-02":row}});};
  const result = await getAlphaVantageHistory(stock,"test-only",mock);
  assert.equal(result.candles.length,1);
});
