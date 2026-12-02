import {spawn} from "node:child_process";
import assert from "node:assert/strict";
import {setTimeout as pause} from "node:timers/promises";
import {chromium} from "playwright";

const port=3099,base="http://127.0.0.1:"+port;
const server=spawn("./node_modules/.bin/next",["start","-p",String(port)],{
  cwd:process.cwd(),env:{...process.env,NODE_ENV:"production"},
  stdio:["ignore","pipe","pipe"]
});
let serverLog="";
server.stdout.on("data",chunk=>{serverLog+=String(chunk).slice(0,3000)});
server.stderr.on("data",chunk=>{serverLog+=String(chunk).slice(0,3000)});
let browser;
try{
  let ready=false;
  for(let i=0;i<100;i++){
    try{const r=await fetch(base,{signal:AbortSignal.timeout(900)});
      if(r.ok){ready=true;break;}
    }catch{/* start-up */}
    await pause(250);
  }
  assert.ok(ready,"Next.js local server did not start: "+serverLog.slice(-1200));
  browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  const context=await browser.newContext({
    viewport:{width:1440,height:850},
    permissions:["clipboard-read","clipboard-write"]
  });
  const page=await context.newPage();
  const exceptions=[];
  page.on("pageerror",err=>exceptions.push(String(err)));
  const now=Date.now();
  const start=Math.floor(now/60000)*60000-121*60000;
  const candles=Array.from({length:121},(_,i)=>{
    const price=3650+Math.sin(i/9)*8+i/60;
    return {date:new Date(start+i*60000).toISOString(),open:price-.2,
      high:price+.8,low:price-1.1,close:price,volume:100};
  });
  const fakeSeries={
    provider:"biquote",asset:"commodity",symbol:"XAU/USD",
    interval:"1min",dataType:"HISTORICAL_INTRADAY",
    indicative:true,candles,currentCandle:candles.at(-1)
  };
  await page.route("**/api/preview/market?**",async route=>{
    await route.fulfill({status:200,contentType:"application/json",
      body:JSON.stringify({data:fakeSeries})});
  });
  // Force the SignalR negotiate to fail so the app's ordinary polling fallback gets a deterministic test tick.
  await page.route("https://biquote.io/hubs/**",route=>route.fulfill({status:503,body:"test only"}));
  await page.route("https://biquote.io/api/**",route=>route.fulfill({
    status:200,contentType:"application/json",
    headers:{"access-control-allow-origin":"*","cache-control":"no-store"},
    body:JSON.stringify({symbol:"XAUUSD",mid:3655.25,
      timestamp:new Date().toISOString(),stale:false,marketState:"open"})
  }));
  await page.goto(base+"/?autoHistory=off",{waitUntil:"domcontentloaded",timeout:30000});
  await page.locator(".brand").waitFor({timeout:15000});
  assert.match(await page.locator(".brand").innerText(),/NTP/);

  // A manual, empty-by-default watchlist must only contain starred symbols.
  assert.equal(await page.locator(".watchItem").count(),0);
  await page.locator(".starToggle").click();
  assert.equal(await page.locator(".watchItem").count(),1);
  await page.locator(".watchRemove").click();
  assert.equal(await page.locator(".watchItem").count(),0);

  // Open live XAU/USD using a local mocked OHLCV provider, not invented market data presented to users.
  await page.getByRole("button",{name:"Emas Live"}).click();
  await page.locator(".chartFrame").first().waitFor({timeout:15000});
  await page.waitForFunction(()=>Boolean(document.querySelector(".quote strong")?.textContent?.trim()),null,{timeout:15000});
  // The clock must be physically attached to the moving price marker and advance once a second.
  await page.locator(".chartLivePricePill").waitFor({timeout:18000});
  const clockFirst=await page.locator(".chartLivePricePill span").textContent();
  assert.match(clockFirst??"",/^\d{2}:\d{2}$/);
  await page.waitForTimeout(1250);
  const clockSecond=await page.locator(".chartLivePricePill span").textContent();
  assert.notEqual(clockFirst,clockSecond,"Live candle clock did not move with the price");

  // Entry, TP and SL are chart drawings: move Entry by dragging its price handle.
  await page.getByRole("button",{name:"+ Tambah Box TP/SL"}).click();
  const entryHandle=page.locator(".tradeLine.entry");
  await entryHandle.waitFor({timeout:10000});
  await entryHandle.scrollIntoViewIfNeeded();
  const originalEntry=Number(await entryHandle.getAttribute("aria-valuenow"));
  assert.ok(Number.isFinite(originalEntry)&&originalEntry>0);
  const entryRect=await entryHandle.boundingBox();
  assert.ok(entryRect&&entryRect.width>120&&entryRect.height>=20,"Entry handle must be easy to grab");
  await page.mouse.move(entryRect.x+Math.min(entryRect.width-15,110),entryRect.y+entryRect.height/2);
  await page.mouse.down();
  await page.mouse.move(entryRect.x+Math.min(entryRect.width-15,110),entryRect.y-55,{steps:12});
  await page.mouse.up();
  try{
    await page.waitForFunction((old)=>{
      const v=Number(document.querySelector(".tradeLine.entry")?.getAttribute("aria-valuenow"));
      return Number.isFinite(v)&&Math.abs(v-old)>.001;
    },originalEntry,{timeout:2500});
  }catch{
    const nowValue=await entryHandle.getAttribute("aria-valuenow");
    const dom=await entryHandle.evaluate(el=>({
      rect:el.getBoundingClientRect().toJSON(),
      touchAction:getComputedStyle(el).touchAction,
      pointerEvents:getComputedStyle(el).pointerEvents
    }));
    throw Error("Draggable Entry failed: initial="+originalEntry+
      ", after="+nowValue+", startRect="+JSON.stringify(entryRect)+", DOM="+JSON.stringify(dom));
  }
  const movedEntry=Number(await entryHandle.getAttribute("aria-valuenow"));
  const targetBefore=Number(await page.locator(".tradeLine.target").getAttribute("aria-valuenow"));
  const stopBefore=Number(await page.locator(".tradeLine.stop").getAttribute("aria-valuenow"));
  assert.ok(targetBefore>movedEntry&&stopBefore<movedEntry,"TP and SL must stay valid after moving Entry");
  // Entry placement also supports click-to-select at an exact chart coordinate.
  await page.getByRole("button",{name:/Tentukan ENTRY di chart/}).click();
  const chartSurface=page.locator(".chartCanvas").first();
  await chartSurface.scrollIntoViewIfNeeded();
  const chartRect=await chartSurface.boundingBox();
  assert.ok(chartRect&&chartRect.width>400&&chartRect.height>250);
  // Lightweight Charts layers two canvases; actual mouse events belong on the top layer.
  await page.mouse.click(chartRect.x+280,chartRect.y+180);
  const selectedEntry=Number(await entryHandle.getAttribute("aria-valuenow"));
  assert.ok(Math.abs(selectedEntry-movedEntry)>.001,
    "Selecting Entry by price-point click did not change the entry");
  assert.equal(await page.locator(".tradeDragCurrentPrice").count(),1);

  // Change language and ensure the navigation really updates.
  await page.getByRole("combobox",{name:"Language"}).selectOption("en");
  assert.equal(await page.locator(".navTabs button").first().innerText(),"Chart");
  await page.getByRole("combobox",{name:"Language"}).selectOption("id");

  // Pine settings modal should expose grouped inputs and persist manually changed values.
  await page.locator(".navTabs button").filter({hasText:"Pine Editor"}).click();
  await page.getByRole("button",{name:"⚙ Pengaturan"}).click();
  await page.locator(".pineModal").waitFor({timeout:15000});
  assert.ok((await page.locator(".pineModalTabs").innerText()).includes("Visibilitas"));
  const fast=page.locator(".pineModalContent").getByLabel("Fast",{exact:true});
  await fast.fill("11");
  await page.locator(".pineModalFooter").getByRole("button",{name:/Terapkan/}).click();
  await page.getByText(/PASS — indikator subset dihitung memakai input yang dipilih/).waitFor({timeout:15000});

  // Open the actual overlay settings on the chart, recheck changed input and styles.
  await page.locator(".navTabs button").filter({hasText:"Grafik"}).click();
  await page.locator(".pineActiveToolbar").waitFor({timeout:15000});
  await page.locator(".pineActiveToolbar button").filter({hasText:"Pengaturan"}).click();
  assert.equal(await page.locator(".pineModalContent").getByLabel("Fast",{exact:true}).inputValue(),"11");
  await page.locator(".pineModalTabs").getByRole("button",{name:"Corak"}).click();
  assert.ok((await page.locator(".pineStyleRow").count())>=2);
  await page.locator(".pineModalTabs").getByRole("button",{name:"Visibilitas"}).click();
  assert.ok((await page.locator(".pineSettingCheck").count())>=2);
  await page.locator(".pineModalFooter").getByRole("button",{name:"Batal"}).click();

  // Fullscreen control should make the chart the document's full screen element on Chromium.
  const fullscreen=page.locator(".chartToolActions button").filter({hasText:"Full"}).first();
  await fullscreen.click();
  await page.waitForFunction(()=>Boolean(document.fullscreenElement),null,{timeout:5000});
  assert.equal(await page.locator(".chartFullscreen").count(),1);
  await page.locator(".chartToolActions button").filter({hasText:"Exit"}).click();
  await page.waitForFunction(()=>!document.fullscreenElement,null,{timeout:5000});

  // Execute an actual Pine strategy (not the legacy indicator-only subset) inside the browser worker.
  await page.locator(".navTabs button").filter({hasText:"Pine Editor"}).click();
  const strategy=`//@version=6
strategy("EMA Cross Demo",overlay=true,initial_capital=10000)
fastLen = input.int(5, "Fast")
slowLen = input.int(10, "Slow")
fastMA = ta.ema(close,fastLen)
slowMA = ta.ema(close,slowLen)
plot(fastMA,title="Fast EMA")
plot(slowMA,title="Slow EMA")
if ta.crossover(fastMA,slowMA)
    strategy.entry("Long",strategy.long)
if ta.crossunder(fastMA,slowMA)
    strategy.close("Long")`;
  await page.locator(".pineEditorSource").fill(strategy);
  await page.getByRole("button",{name:"Analisis & Jalankan Pine"}).click();
  try{await page.getByText(/EKSEKUSI EKSPERIMENTAL DENGAN CATATAN|PASS EKSPERIMENTAL/).waitFor({timeout:20000});}
  catch{
    const errors=await page.locator(".message").allInnerTexts();
    throw Error("Pine browser strategy runtime: "+errors.join(" | "));
  }
  await page.locator(".navTabs button").filter({hasText:"Grafik"}).click();
  await page.locator(".pineActiveToolbar").waitFor({timeout:15000});

  // Save the active strategy, then run it from Backtesting using its own rules.
  await page.locator(".pineActiveToolbar").getByRole("button",{name:"Simpan indikator"}).click();
  await page.locator(".navTabs button").filter({hasText:/Backtest/}).click();
  const savedSelector=page.getByRole("combobox",{name:"Saved backtest indicator"});
  await savedSelector.selectOption({label:"EMA Cross Demo"});
  await page.getByRole("button",{name:"Backtest indikator terpilih"}).click();
  await page.getByText(/EMA Cross Demo · 121 candle · Eksperimental/).waitFor({timeout:25000});
  await savedSelector.selectOption("native:CCI");
  await page.getByRole("button",{name:"Backtest indikator terpilih"}).click();
  await page.getByText(/Plot: CCI · 121 candle/).waitFor({timeout:20000});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ntp-saved-backtest-v1")||"{}").choice==="native:CCI",null,{timeout:5000});

  // Exercise named arguments from the reported Pine failure with authentic entry/exit logic.
  await page.locator(".navTabs button").filter({hasText:"Pine Editor"}).click();
  const bracketScript=[
    '//@version=6',
    'strategy("Named Bracket Visual Test",overlay=true)',
    'var float ep=na',
    'var float tp=na',
    'var float sl=na',
    'var int start=na',
    'var box reward=na',
    'var box risk=na',
    'qty=1',
    'if bar_index==95',
    '    ep:=close',
    '    tp:=close+1',
    '    sl:=close-5',
    '    start:=bar_index',
    '    strategy.entry("BUY",strategy.long,qty=qty)',
    'if strategy.position_size!=0 and strategy.position_size[1]==0',
    '    reward:=box.new(left=start,top=tp,right=bar_index,bottom=ep,bgcolor=color.new(color.green,82))',
    '    risk:=box.new(left=start,top=ep,right=bar_index,bottom=sl,bgcolor=color.new(color.red,82))',
    'if strategy.position_size>0',
    '    strategy.exit("BUY EXIT","BUY",stop=sl,limit=tp)',
    '    if not na(reward)',
    '        box.set_right(reward,bar_index)',
    '    if not na(risk)',
    '        box.set_right(risk,bar_index)',
    'plotshape(bar_index==95,title="VALID BUY",text="BUY",location=location.belowbar,color=color.green)',
    'plotshape(bar_index==105,title="VALID SELL",text="SELL",location=location.abovebar,color=color.red)'
  ].join("\n");
  await page.locator(".pineEditorSource").fill(bracketScript);
  await page.getByRole("button",{name:"Analisis & Jalankan Pine"}).click();
  await page.getByText(/PASS EKSPERIMENTAL|EKSEKUSI EKSPERIMENTAL DENGAN CATATAN/).waitFor({timeout:25000});
  await page.locator(".navTabs button").filter({hasText:"Grafik"}).click();
  await page.locator(".pineScriptBox").first().waitFor({timeout:15000});
  assert.equal(await page.locator(".pineScriptBox").count(),2);
  for(const side of ["buy","sell"]){
    const label=page.locator(".pineSignalLabel."+side);
    await label.waitFor();
    assert.equal(await label.locator(".pineSignalArrow").count(),1);
    const anchor=await label.getAttribute("class");
    assert.ok(anchor.includes(side==="buy"?"pineAnchorBelow":"pineAnchorAbove"));
  }

  // Native Pine drawing objects must appear on the actual chart, not merely in the worker.
  await page.locator(".navTabs button").filter({hasText:"Pine Editor"}).click();
  const drawingsScript=[
    '//@version=6',
    'indicator("BOS/CHoCH Native Drawings", overlay=true)',
    'if bar_index == 7',
    '    label.new(7, high + 2, "CHoCH")',
    '    line.new(7, close, 15, close)',
    '    box.new(7, high + 4, 15, low - 4)'
  ].join("\n");
  await page.locator(".pineEditorSource").fill(drawingsScript);
  await page.getByRole("button",{name:"Analisis & Jalankan Pine"}).click();
  await page.getByText(/PASS EKSPERIMENTAL/).waitFor({timeout:20000});
  await page.locator(".navTabs button").filter({hasText:"Grafik"}).click();
  await page.locator(".chartFrame").first().locator(".pineScriptBox").waitFor({timeout:15000});
  assert.equal(await page.locator(".pineScriptBox").count(),1);
  assert.equal(await page.locator(".pineScriptLine").count(),1);
  assert.equal(await page.locator(".pineScriptLabel").count(),1);
  assert.equal(await page.locator(".pineScriptLabel").first().textContent(),"CHoCH");
  assert.equal(await page.locator(".pineRealizedTrade").count(),0,
    "Do not invent trades or TP/SL from an indicator with no positions");

  // Persist chart state and calculate the active Pine again after a real page reload.
  await page.locator(".pineActiveToolbar").getByRole("button",{name:"Simpan indikator"}).click();
  await page.locator(".themeButton").click();
  await page.locator(".workspace.light").waitFor();
  await page.evaluate(()=>history.replaceState(null,"","/"));
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator(".workspace.light").waitFor({timeout:15000});
  await page.locator(".pineScriptBox").waitFor({timeout:25000});
  assert.equal(await page.locator(".pineScriptLabel").first().textContent(),"CHoCH");
  assert.ok(await page.locator(".tradeLine.entry").count()>0,"manual Entry did not survive reload");
  assert.match(await page.locator(".pineActiveToolbar").innerText(),/BOS\/CHoCH Native Drawings/);
  await page.locator(".navTabs button").filter({hasText:/Backtest/}).click();
  await page.waitForFunction(()=>document.querySelector('select[aria-label="Saved backtest indicator"]')?.value==="native:CCI",null,{timeout:10000});
  assert.equal(await page.getByRole("combobox",{name:"Saved backtest indicator"}).inputValue(),"native:CCI");
  assert.ok((await page.getByRole("combobox",{name:"Saved backtest indicator"}).innerText()).includes("EMA Cross Demo"));

  // NTP 4.0 local archive is separate from live data and survives a reload.
  await page.locator(".navTabs button").filter({hasText:"Grafik"}).click();
  await page.locator("summary").filter({hasText:"Historical Storage 4.0"}).click();
  await page.getByText(/TERSIMPAN LOKAL/).waitFor({timeout:15000});
  assert.ok((await page.locator("details").filter({has:page.locator("summary").filter({hasText:"Historical Storage 4.0"})}).innerText()).includes("biquote"));
  await page.locator("summary").filter({hasText:"Data & Riwayat"}).click();
  const historicalCsv="timestamp,open,high,low,close\n"+Array.from({length:10001},(_,i)=>new Date(Date.UTC(2025,0,1)+i*60000).toISOString()+",100,101,99,100").join("\n");
  await page.getByLabel(/Import historical OHLC CSV/).setInputFiles({name:"fixture-only.csv",mimeType:"text/csv",buffer:Buffer.from(historicalCsv)});
  await page.getByText(/TERSIMPAN LOKAL — 10.001 candle/).waitFor({timeout:25000});
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByText(/Workspace dipulihkan/).waitFor({timeout:25000});
  await page.locator("summary").filter({hasText:"Historical Storage 4.0"}).click();
  const archivePanel=page.locator("details").filter({has:page.locator("summary").filter({hasText:"Historical Storage 4.0"})});
  await archivePanel.getByText("10.001",{exact:true}).waitFor({timeout:15000});
  assert.ok((await archivePanel.innerText()).includes("biquote"));
  assert.ok((await archivePanel.innerText()).includes("user-import"));
  assert.deepEqual(exceptions,[],"Browser runtime errors: "+exceptions.join("\n"));
  console.log("BROWSER_SMOKE_PASS: saved indicator library, saved Pine backtest, CCI backtest, reload restores active Pine drawings, theme, trade box, selected backtest, plus earlier chart tests");
}finally{
  if(browser)await browser.close();
  server.kill("SIGTERM");
}
