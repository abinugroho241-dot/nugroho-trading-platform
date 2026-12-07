// Pass the fixed NTP engine file extracted from Git and the laboratory M1 CSV.
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const [engineFile, barsFile] = process.argv.slice(2);
const digest = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const { MODEL, createEngine } = await import(pathToFileURL(resolve(engineFile)));
const minute = (iso) => Date.parse(iso) / 60000;
const options = {
  start: minute("2025-01-01T00:00:00Z"),
  end: minute("2026-01-01T00:00:00Z"),
  lot: 0.01, capital: 1000, currency: "USD", rate: 16000, spread: 0.32,
};
const engine = createEngine(MODEL, options);
const lines = createInterface({ input: createReadStream(barsFile), crlfDelay: Infinity });
let hasHeader = false;
for await (const line of lines) {
  if (!hasHeader) {
    if (line !== "timestamp,open,high,low,close,volume") throw new Error("Unexpected OHLCV header");
    hasHeader = true;
    continue;
  }
  const [closeTime, open, high, low, close] = line.split(",");
  // Laboratory timestamps label availability; ESE consumes UTC opening minutes.
  engine.step(minute(closeTime) - 1, Number(open), Number(high), Number(low), Number(close));
}
const result = engine.result();
if (result.bars === 0) throw new Error("No M1 observations");
const evidence = {
  source_commit: "9b53716c6db9f67c0062ea1e10dc6dad7e398cc3",
  engine_sha256: digest(engineFile),
  normalized_bars_sha256: digest(barsFile),
  scope: "frozen_reference_engine_descriptive_replay",
  assumptions: {
    close_time_from_utc: "2025-01-01T00:00:00Z",
    close_time_through_utc: "2026-01-01T00:00:00Z",
    price_basis: "bid", initial_usd: options.capital,
    lot: options.lot, fixed_spread_usd_per_oz: options.spread,
  },
  bars: result.bars,
  closed_trades: result.trades.length,
  ambiguous_exit_bars: result.amb,
  net_closed_pnl_usd: result.pnl,
  max_closed_pnl_drawdown_usd: result.dd,
  win_rate_pct: result.wr,
  profit_factor: Number.isFinite(result.pf) ? result.pf : null,
  open_position_at_end: Boolean(result.open),
  limitations: [
    "Model fitting and threshold-selection provenance were not independently verified.",
    "The reference enters at the signal close and uses an OHLC heuristic for ambiguous exits.",
    "Fixed spread and lot are scenarios; observed ask OHLC, financing, and broker margin are unavailable.",
    "This is not a holdout or V1.0 acceptance result.",
  ],
};
console.log(JSON.stringify(evidence, null, 2));
