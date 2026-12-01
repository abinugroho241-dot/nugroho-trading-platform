import test from "node:test";
import assert from "node:assert/strict";
import {formatChartTimestamp} from "../lib/chart/time.ts";
test("M1 timestamp displays WIB without altering UTC bar time",()=>{
 const label=formatChartTimestamp("2026-12-01T07:05:00.000Z","Asia/Jakarta","id","full");
 assert.match(label,/14[.:]05/);
 const utc=formatChartTimestamp(1796108700,"UTC","en","time");
 assert.match(utc,/07[.:]05/);
});
test("D1 date stays calendar day without timezone shift",()=>{
 const a=formatChartTimestamp("2026-12-01","America/New_York","id","full");
 assert.match(a,/2026/);assert.match(a,/01/);
});
test("invalid dates return placeholder",()=>{
 assert.equal(formatChartTimestamp("garbage","UTC"),"—");
});
