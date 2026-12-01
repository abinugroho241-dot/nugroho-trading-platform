import test from "node:test";
import assert from "node:assert/strict";
import { mergeHistoryCSV } from "../lib/market/history-merge.ts";

const metadata={asset:"commodity",symbol:"XAU/USD",interval:"1min"};
const a="timestamp,open,high,low,close\n2025-01-02T00:00:00Z,2640,2641,2639,2640.5\n2025-01-02T00:01:00Z,2640.5,2642,2640,2641";
const b="timestamp,open,high,low,close\n2025-01-02T00:01:00Z,2640.5,2642,2640,2641\n2025-01-02T00:02:00Z,2641,2641,2640,2640.5";

test("merge two months with identical overlap and sorted timestamps",()=>{
  const m=mergeHistoryCSV([{name:"feb.csv",text:b},{name:"jan.csv",text:a}],metadata);
  assert.equal(m.candles.length,3);
  assert.equal(m.overlappingRows,1);
  assert.equal(m.sourceFiles,2);
  assert.equal(m.candles[0].date,"2025-01-02T00:00:00.000Z");
});

test("reject conflicting overlapping candles",()=>{
  const conflicting=b.replace("2640.5,2642,2640,2641","2640.5,2643,2640,2641");
  assert.throws(()=>mergeHistoryCSV([{name:"a.csv",text:a},{name:"b.csv",text:conflicting}],metadata),/Conflicting OHLC/);
});
