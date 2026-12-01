import test from "node:test";
import assert from "node:assert/strict";
import { auditHistory } from "../lib/market/history-audit.ts";

const candle = (date) => ({ date, open: 1, high: 1, low: 1, close: 1, volume: null });

test("audit detects an omitted M1 candle within the same session", () => {
  const a = auditHistory([
    candle("2025-01-02T10:00:00Z"),
    candle("2025-01-02T10:01:00Z"),
    candle("2025-01-02T10:03:00Z")
  ], "1min");
  assert.equal(a.observations, 3);
  assert.equal(a.missingIntervalsWithinSessions, 1);
  assert.equal(a.largestGapMinutes, 2);
  assert.equal(a.coverageCalendarPct, 75);
});

test("audit does not mark weekend breaks as missing intraday candles", () => {
  const a = auditHistory([
    candle("2025-01-03T22:00:00Z"),
    candle("2025-01-06T00:00:00Z")
  ], "1min");
  assert.equal(a.missingIntervalsWithinSessions, 0);
  assert.ok(a.largestGapMinutes > 1440);
});

test("audit detects duplicates and out-of-order history", () => {
  const a = auditHistory([
    candle("2025-01-02T10:02:00Z"),
    candle("2025-01-02T10:01:00Z"),
    candle("2025-01-02T10:01:00Z")
  ], "1min");
  assert.equal(a.duplicateTimestamps, 1);
  assert.equal(a.outOfOrderTimestamps, 1);
});
