export type AssetClass = "stock" | "forex";
export type Candle = { date: string; open: number; high: number; low: number; close: number; volume: number | null };
export type MarketQuery = { asset: AssetClass; symbol: string; interval: "1d" };
export type HistoricalSeries = { provider: string; asset: AssetClass; symbol: string; interval: "1d"; dataType: "END_OF_DAY"; candles: Candle[] };
