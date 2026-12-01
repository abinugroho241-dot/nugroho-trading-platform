import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeBiquote,getBiquoteHistory,supportsBiquote} from "../lib/market/biquote.ts";
import {parseMarketQuery} from "../lib/market/router.ts";
const q=parseMarketQuery("commodity","XAUUSD","1min");const closed={openTime:"2026-01-01T00:00:00Z",open:100,high:102,low:99,close:101,tickVolume:10,isOpen:false};
test("Biquote normalizes gold bars, omits open candle and preserves source",()=>{const v=normalizeBiquote({symbol:"XAUUSD",interval:"1m",bars:[closed,{...closed,openTime:"2026-01-01T00:01:00Z",isOpen:true}]},q);assert.equal(v.candles.length,1);assert.equal(v.indicative,true);assert.equal(v.candles[0].volume,null);assert.equal(v.candles[0].date,"2026-01-01T00:00:00.000Z");});
test("Biquote cannot substitute stock CFDs for equities or wrong symbol",()=>{assert.equal(supportsBiquote({asset:"stock",interval:"1d"}),false);assert.throws(()=>parseMarketQuery("stock","BBCA","1d","XIDX","biquote"));assert.throws(()=>normalizeBiquote({symbol:"XAGUSD",interval:"1m",bars:[closed]},q),/SYMBOL_MISMATCH/);});
test("Biquote request uses documented symbol and interval",async()=>{const mock=async(url)=>{const u=new URL(url);assert.equal(u.hostname,"biquote.io");assert.equal(u.pathname,"/api/XAUUSD/ohlc");assert.equal(u.searchParams.get("interval"),"1m");return Response.json({symbol:"XAUUSD",interval:"1m",bars:[closed]})};assert.equal((await getBiquoteHistory(q,mock)).candles.length,1)});
