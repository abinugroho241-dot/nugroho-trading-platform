import type { Candle, Interval } from "./types";

export type HistoryAudit = {
  observations: number;
  first: string | null;
  last: string | null;
  spanDays: number;
  duplicateTimestamps: number;
  outOfOrderTimestamps: number;
  missingIntervalsWithinSessions: number;
  largestGapMinutes: number;
  expectedMinuteSlotsCalendar: number | null;
  coverageCalendarPct: number | null;
  note: string;
};

const minutes: Partial<Record<Interval, number>> = {
  "1min": 1, "5min": 5, "15min": 15, "30min": 30,
  "45min": 45, "1h": 60, "2h": 120, "4h": 240, "8h": 480
};

/** Calendar coverage is diagnostic only: trading closures are not missing data. */
export function auditHistory(candles: Candle[], interval: Interval): HistoryAudit {
  const step = minutes[interval] ?? null;
  let duplicateTimestamps = 0, outOfOrderTimestamps = 0;
  let missingIntervalsWithinSessions = 0, largestGapMinutes = 0;
  const unique = new Set<string>();
  let previous = Number.NaN;
  for (const candle of candles) {
    const ms = Date.parse(candle.date);
    if (!Number.isFinite(ms)) throw Error("INVALID_HISTORY_TIMESTAMP");
    if (unique.has(candle.date)) duplicateTimestamps++;
    unique.add(candle.date);
    if (Number.isFinite(previous)) {
      const diff = (ms - previous) / 60000;
      if (diff < 0) outOfOrderTimestamps++;
      if (diff > 0) {
        largestGapMinutes = Math.max(largestGapMinutes, diff);
        // Gap counts exclude long weekend/holiday breaks (>= 24h).
        // This is a heuristic and MUST NOT be treated as a complete session calendar.
        if (step && diff > step * 1.5 && diff < 1440) {
          missingIntervalsWithinSessions += Math.max(0, Math.round(diff / step) - 1);
        }
      }
    }
    previous = ms;
  }
  const first = candles[0]?.date ?? null, last = candles.at(-1)?.date ?? null;
  const startMs = first ? Date.parse(first) : NaN, endMs = last ? Date.parse(last) : NaN;
  const spanDays = Number.isFinite(startMs) && Number.isFinite(endMs) ?
    Math.max(0, (endMs - startMs) / 86400000) : 0;
  const expectedMinuteSlotsCalendar = step && Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.floor((endMs - startMs) / (step * 60000)) + 1 : null;
  const coverageCalendarPct = expectedMinuteSlotsCalendar
    ? Math.round(10000 * unique.size / expectedMinuteSlotsCalendar) / 100 : null;
  return {
    observations: candles.length, first, last, spanDays,
    duplicateTimestamps, outOfOrderTimestamps,
    missingIntervalsWithinSessions, largestGapMinutes,
    expectedMinuteSlotsCalendar, coverageCalendarPct,
    note: "Calendar coverage includes weekends/holidays; intraday gap detection is heuristic. Verify against the instrument's trading sessions and provider provenance."
  };
}
