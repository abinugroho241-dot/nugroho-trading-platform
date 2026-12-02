export type AssetClass = "stock" | "forex" | "commodity";
export type Interval = "1min"|"5min"|"15min"|"30min"|"45min"|"1h"|"2h"|"4h"|"8h"|"1d"|"1w"|"1mo";
export type Candle = { date: string; open: number; high: number; low: number; close: number; volume: number | null };
export type MarketQuery = { asset: AssetClass; symbol: string; interval: Interval; exchange?: string; provider?: "alpha-vantage"|"twelve-data"|"biquote" };
export type HistoricalSeries = { provider: string; asset: AssetClass; symbol: string; interval: Interval; dataType: "END_OF_DAY"|"HISTORICAL_INTRADAY"|"HISTORICAL_WEEKLY"|"HISTORICAL_MONTHLY"; candles: Candle[]; exchange?: string; timezone?: string; indicative?: boolean; currentCandle?: Candle; imported?: boolean; archiveId?: string; offline?: boolean };
