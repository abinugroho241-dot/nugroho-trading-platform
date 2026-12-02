import test from "node:test";
import assert from "node:assert/strict";
import {validateFills,parseReferenceCandles,parseReferenceFills} from "../lib/strategy/signal-validation.ts";
const a={time:1760000000,action:"BUY",price:3600.1},b={time:1760000060,action:"BUY EXIT",price:3602};
test("strict zero miss requires nonempty reference and all fills",()=>{
 assert.equal(validateFills([a,b],[a,b]).status,"ZERO_MISS");
 assert.equal(validateFills([],[]).status,"NOT_VERIFIED");
 assert.equal(validateFills([a,b],[a,b],["runtime warning"]).status,"NOT_VERIFIED");
});
test("one shifted candle is one missing and one extra; no fuzzy match",()=>{
 const r=validateFills([a,b],[{...a,time:a.time+60},b]);
 assert.equal(r.status,"MISMATCH");assert.equal(r.missing,1);assert.equal(r.extra,1);
});
test("direction and exact price are audited; duplicate fill is extra",()=>{
 assert.equal(validateFills([a,b],[a,{...b,price:3602.01}]).priceMismatch,1);
 assert.equal(validateFills([a,b],[a,a,b]).extra,1);
 assert.equal(validateFills([a,b],[{...a,action:"SELL"},b]).missing,1);
});
test("CSV export parses reverse trade order and timezone",()=>{
 const r=parseReferenceFills('Trade #,Type,Signal,Date and time,Price USD\n1,Exit long,"BUY EXIT",2026-12-02 09:00,3602\n1,Entry long,BUY,2026-12-02 08:43,3600.1',"WIB");
 assert.equal(r[0].time,Date.parse("2026-12-02T01:43:00Z")/1000);assert.equal(r[1].action,"BUY EXIT");
});
test("reference candles reject duplicate or malformed rows",()=>{
 const rows=Array.from({length:10},(_,i)=>[1760000000+i*60,100,101,99,100].join(","));
 const csv="time,open,high,low,close\n"+rows.join("\n");
 assert.equal(parseReferenceCandles(csv,"UTC").length,10);
 assert.throws(()=>parseReferenceCandles(csv+"\n"+rows[0],"UTC"),/duplikat/);
 assert.throws(()=>parseReferenceFills("time,action,price\n1760000000,BUY,abc","UTC"),/Harga/);
});
