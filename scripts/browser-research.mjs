import { chromium } from "playwright";
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:3000");
 await page.getByLabel("Runner access token").fill("ci-smoke-secret");
 const rows=["timestamp,open,high,low,close"];
 for(let i=0;i<60;i++){const c=100+i;rows.push([new Date(Date.UTC(2024,0,1+i)).toISOString(),c,c+1,c-1,c].join(","));}
 await page.locator('input[type=file]').setInputFiles({name:"fixture.csv",mimeType:"text/csv",buffer:Buffer.from(rows.join("\n"))});
 await page.getByLabel("Engine",{exact:true}).selectOption("comparison");
 await page.getByLabel("Train bars").fill("30");
 await page.getByLabel("Test bars / fold").fill("10");
 await page.getByLabel("Monte Carlo simulations").fill("20");
 await page.getByLabel("Data as-of").fill("2024-03-01");
 await page.getByLabel("sma cross",{exact:true}).uncheck();
 await page.getByLabel("Momentum lookback").fill("5");
 const pending=page.waitForResponse(r=>r.url().endsWith("/api/research/run")&&r.request().method()==="POST",{timeout:60000});
 await page.getByRole("button",{name:/Jalankan Research Runner/}).click();
 const response=await pending;
 if(!response.ok())throw new Error("Browser API status "+response.status()+": "+await response.text());
 await page.getByRole("heading",{name:"Strategy comparison"}).waitFor({timeout:60000});
 await page.getByText("momentum / advanced",{exact:true}).first().waitFor();
 await page.reload();
 await page.getByRole("button",{name:"Buka laporan"}).first().click();
 await page.getByRole("heading",{name:"Strategy comparison"}).waitFor();
 console.log("Browser comparison and persistent history passed");
 const {pathToFileURL}=await import("node:url");
 const {resolve}=await import("node:path");
 await page.goto(pathToFileURL(resolve("laboratory/dashboard/index.html")).href);
 const payload='<img src=x onerror="window.__injected=1">';
 await page.locator('input[type=file]').setInputFiles({name:"hostile.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({engine:payload,scope:payload,reports:[{strategy:payload,folds:[{metrics:{net_profit:null,max_drawdown:null},equity:[1]}]}],limitations:[payload]}))});
 await page.getByText("Loaded report successfully.").waitFor();
 if(await page.locator("img").count() || await page.evaluate(()=>window.__injected))throw new Error("Offline viewer HTML injection");
 if(await page.locator("#folds td").nth(2).textContent()!=="—")throw new Error("Missing metric rendered as zero");
 console.log("Offline viewer injection and missing metric regression passed");
} finally {await browser.close();}
