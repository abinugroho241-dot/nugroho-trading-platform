import test from "node:test";
import assert from "node:assert/strict";
import {zipSync,strToU8} from "fflate";
import {parseGoldM1Archive} from "../lib/market/sepaul-archive.ts";

const csv="time,open,high,low,close,tick_volume,spread,real_volume\n"+
 "2024-12-31 23:59:00,2600,2602,2599,2601,1,0,0\n"+
 "2025-01-02 00:00:00,2640,2641,2639,2640.5,5,0,0\n"+
 "2025-01-02 00:01:00,2640.5,2642,2640,2641,6,0,0\n"+
 "2025-01-02 00:01:00,2640.5,2642,2640,2641,6,0,0\n"+
 "2026-01-01 00:00:00,2700,2702,2699,2701,1,0,0\n";
const make=(content)=>zipSync({"xauusd_m1.csv":strToU8(content)});

test("parse selected year from licensed archive and retain only historical M1 candles",()=>{
 const a=parseGoldM1Archive(make(csv),2025);
 assert.equal(a.series.provider,"sepaulresearch-ccby4");
 assert.equal(a.series.candles.length,2);
 assert.equal(a.duplicatesRemoved,1);
 assert.equal(a.series.candles[0].date,"2025-01-02T00:00:00.000Z");
 assert.equal(a.series.candles[0].volume,5);
 assert.equal(a.license,"CC BY 4.0");
});
test("reject OHLC anomalies",()=>{
 const bad=csv.replace("2640,2641,2639,2640.5","2640,2638,2639,2640.5");
 assert.throws(()=>parseGoldM1Archive(make(bad),2025),/BAD_ARCHIVE_OHLC/);
});
test("reject missing M1 entry",()=>{
 assert.throws(()=>parseGoldM1Archive(zipSync({"wrong.csv":strToU8(csv)}),2025),/M1_ARCHIVE_ENTRY_NOT_FOUND/);
});
