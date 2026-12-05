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
} finally {await browser.close();}
