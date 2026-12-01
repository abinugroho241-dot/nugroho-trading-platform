import type { Candle, MarketQuery, HistoricalSeries } from "./types";

type Obj = Record<string, unknown>;
function object(value: unknown): Obj {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_PROVIDER_RESPONSE");
  return value as Obj;
}
function numeric(value: unknown): number {
  if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && value.trim() === "")) throw new Error("INVALID_CANDLE");
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error("INVALID_CANDLE");
  return result;
}
export function parseQuery(asset: string | null, symbol: string | null, interval: string | null): MarketQuery {
  const normalized = symbol?.trim().toUpperCase() ?? "";
  if (interval !== null && interval !== "1d") throw new Error("UNSUPPORTED_INTERVAL");
  if (asset === "stock" && /^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(normalized)) return { asset, symbol: normalized, interval: "1d" };
  if (asset === "forex" && /^[A-Z]{3}\/[A-Z]{3}$/.test(normalized) && normalized.slice(0,3) !== normalized.slice(4)) return { asset, symbol: normalized, interval: "1d" };
  throw new Error("INVALID_SYMBOL");
}
export function normalizeAlphaVantage(raw: unknown, query: MarketQuery): HistoricalSeries {
  const root = object(raw);
  if ("Note" in root) throw new Error("PROVIDER_LIMIT");
  if ("Information" in root) {
    const info = typeof root.Information === "string" ? root.Information.toLowerCase() : "";
    if (/premium|subscribe|subscription|entitlement/.test(info)) throw new Error("PROVIDER_ENTITLEMENT_REQUIRED");
    if (/rate limit|requests per|frequency|quota/.test(info)) throw new Error("PROVIDER_LIMIT");
    if (/invalid api key|invalid apikey|api key is invalid/.test(info)) throw new Error("PROVIDER_KEY_REJECTED");
    throw new Error("PROVIDER_UNAVAILABLE");
  }
  if ("Error Message" in root) throw new Error("PROVIDER_REJECTED");
  const names = query.asset === "stock" ? {"1d":"Time Series (Daily)","1w":"Weekly Time Series","1mo":"Monthly Time Series"} : {"1d":"Time Series FX (Daily)","1w":"Time Series FX (Weekly)","1mo":"Time Series FX (Monthly)"};
  if(query.asset==="commodity"||!["1d","1w","1mo"].includes(query.interval))throw Error("UNSUPPORTED_INTERVAL");
  const rows=object(root[names[query.interval as "1d"|"1w"|"1mo"]]);
  const candles: Candle[] = Object.entries(rows).map(([date, row]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("INVALID_DATE");
    const parsed = new Date(date + "T00:00:00Z");
    if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0,10) !== date) throw new Error("INVALID_DATE");
    const r = object(row);
    const open = numeric(r["1. open"]), high = numeric(r["2. high"]), low = numeric(r["3. low"]), close = numeric(r["4. close"]);
    const volume = query.asset === "stock" ? numeric(r["5. volume"]) : null;
    if (low <= 0 || high < Math.max(open, close, low) || low > Math.min(open, close) || (volume !== null && (!Number.isInteger(volume) || volume < 0))) throw new Error("INVALID_CANDLE");
    return { date, open, high, low, close, volume };
  }).sort((a,b) => a.date.localeCompare(b.date));
  if (candles.length === 0) throw new Error("EMPTY_SERIES");
  return { provider: "alpha-vantage", asset: query.asset, symbol: query.symbol, interval: query.interval, dataType: query.interval==="1w"?"HISTORICAL_WEEKLY":query.interval==="1mo"?"HISTORICAL_MONTHLY":"END_OF_DAY", candles:candles.slice(-1000) };
}
export async function getAlphaVantageHistory(query: MarketQuery, key: string, fetcher: typeof fetch = fetch): Promise<HistoricalSeries> {
  if(query.asset==="commodity"||!["1d","1w","1mo"].includes(query.interval))throw Error("UNSUPPORTED_INTERVAL");
  const period=query.interval==="1w"?"WEEKLY":query.interval==="1mo"?"MONTHLY":"DAILY";
  const params = new URLSearchParams({ apikey: key, datatype: "json" });
  if(query.interval==="1d")params.set("outputsize","compact");
  if(query.asset==="stock"){params.set("function","TIME_SERIES_"+period);params.set("symbol",query.symbol)}
  else{const [from,to]=query.symbol.split("/");params.set("function","FX_"+period);params.set("from_symbol",from);params.set("to_symbol",to)}
  const response = await fetcher("https://www.alphavantage.co/query?" + params.toString(), { signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (response.status === 429) throw new Error("PROVIDER_LIMIT");
  if (!response.ok) throw new Error("PROVIDER_UNAVAILABLE");
  return normalizeAlphaVantage(await response.json(), query);
}
