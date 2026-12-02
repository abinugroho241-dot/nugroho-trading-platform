import { parseHistoryCSV } from "./csv-history.ts";
import type { HistoricalSeries, AssetClass, Interval, Candle } from "./types";

export type HistoryFile = { name: string; text: string };
const maxTotal = 600000;
export function mergeHistoryCSV(files: HistoryFile[], meta: {
  asset: AssetClass; symbol: string; interval: Interval; exchange?: string;
}): HistoricalSeries & { sourceFiles: number; overlappingRows: number } {
  if (files.length < 1 || files.length > 36) throw Error("Upload 1–36 CSV history files.");
  const ordered = files.map(f => ({...f})).sort((a,b) => a.name.localeCompare(b.name));
  const seen = new Map<string, Candle>();
  let overlappingRows = 0;
  let total = 0;
  for (const file of ordered) {
    const data = parseHistoryCSV(file.text, meta);
    total += data.candles.length;
    if (total > maxTotal) throw Error("The combined dataset exceeds 600,000 candles.");
    for (const candle of data.candles) {
      const prior = seen.get(candle.date);
      if (prior) {
        if (prior.open!==candle.open || prior.high!==candle.high ||
            prior.low!==candle.low || prior.close!==candle.close ||
            prior.volume!==candle.volume) {
          throw Error("Conflicting OHLC values at " + candle.date +
            "; verify file sources and bid/ask price type.");
        }
        overlappingRows++;
      } else seen.set(candle.date, candle);
    }
  }
  const candles = [...seen.values()].sort((a,b)=>a.date.localeCompare(b.date));
  if (!candles.length) throw Error("EMPTY_HISTORY");
  const intraday = !["1d","1w","1mo"].includes(meta.interval);
  return {
    provider: "user-import", asset: meta.asset, symbol: meta.symbol.toUpperCase(),
    interval: meta.interval, exchange: meta.exchange,
    timezone: "UTC (assumed if timestamps lack timezone)",
    dataType: intraday ? "HISTORICAL_INTRADAY" :
      meta.interval === "1w" ? "HISTORICAL_WEEKLY" :
      meta.interval === "1mo" ? "HISTORICAL_MONTHLY" : "END_OF_DAY",
    candles, imported: true, sourceFiles: files.length, overlappingRows
  };
}
