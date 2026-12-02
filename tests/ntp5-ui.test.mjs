import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('NTP 5 home preserves original interactive chart and all navigation',()=>{
const s=read('app/components/workspace.tsx');
assert.ok(s.includes('useState<typeof tabs[number]>("Market & Chart")'));
for(const key of ['Market & Chart','NHC ESE','Indicators','Pine Editor','Backtesting','Optimization','Alerts','Custom Lab','Research Reports','Version History','System Settings'])assert.ok(s.includes('tab==="'+key+'"'),key);
assert.ok(s.includes('<Chart candles={candles} traces={overlay}'));
assert.ok(s.includes('onTradePriceChange='));
assert.ok(s.includes('/nhc-ese/index.html?embed=1'));
assert.ok(s.includes('pickStarred(key)'));
});
test('NTP 5 preserves exact ESE engine and TradingView indicator blobs',()=>{
for(const [path,expected] of [['public/nhc-ese/engine.mjs','861a7a110ef096be917d941815f7ea3c52117225'],['public/nhc-ese/NHC_Scalping_V1.3_ESE.pine','372ee0f6cff01102ffcc64af5854d6eebe2b8df5']]){
const b=readFileSync(new URL('../'+path,import.meta.url));
const hash=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');assert.equal(hash,expected,path);
}
});
test('NTP 5 watchlist and alert readiness do not invent data',()=>{
const s=read('app/components/workspace.tsx');assert.ok(s.includes('current?fmt(displayLast?.close'));assert.ok(s.includes('alertHealth?.monitorActive?"ACTIVE":"NOT ACTIVE"'));assert.ok(s.includes('alertHealth?.deliveryVerified?"VERIFIED":"UNVERIFIED"'));
});
