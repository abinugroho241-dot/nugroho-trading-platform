const bars = ["timestamp,open,high,low,close"];
for (let i = 0; i < 60; i++) {
  const date = new Date(Date.UTC(2024, 0, 1 + i)).toISOString();
  const close = 100 + i + Math.sin(i / 3) * 2;
  bars.push(`${date},${close - 0.5},${close + 1},${close - 1},${close}`);
}
const denied = await fetch("http://127.0.0.1:3000/api/research/run", { method: "POST", headers: { "content-type": "application/json", "x-lab-token": "wrong-token" }, body: "{}" });
if (denied.status !== 401) throw new Error(`Expected unauthorized request to be rejected, received ${denied.status}.`);
const response = await fetch("http://127.0.0.1:3000/api/research/run", {
  method: "POST",
  headers: { "content-type": "application/json", "x-lab-token": "ci-smoke-secret" },
  body: JSON.stringify({
    csv: bars.join("\n"), strategies: ["buy_and_hold", "momentum"],
    trainSize: 30, testSize: 10, simulations: 20, capital: 10000,
    feeBps: 10, slippageBps: 5, momentumLookback: 5,
    asOf: "2024-03-01T23:59:59Z", symbol: "CI-TEST", timeframe: "1d"
  })
});
const payload = await response.json();
if (!response.ok) throw new Error(`Research API failed (${response.status}): ${payload.error}`);
if (!payload.report || payload.report.reports?.length !== 2) throw new Error("Expected two strategy reports.");
if (payload.report.reports.some(r => !r.complete || r.folds.length !== 3)) throw new Error("Expected three complete OOS folds per strategy.");
if (payload.report.reports.some(r => r.bootstrap_by_fold?.length !== 3)) throw new Error("Expected fold-isolated Monte Carlo results.");
console.log("Python runner integration smoke test passed: 2 strategies × 3 OOS folds.");

const compared = await fetch("http://127.0.0.1:3000/api/research/run", {
 method:"POST", headers:{"content-type":"application/json","x-lab-token":"ci-smoke-secret"},
 body:JSON.stringify({csv:bars.join("\n"),strategies:["momentum"],mode:"comparison",optimize:true,trainSize:30,testSize:10,simulations:20,momentumLookback:5,asOf:"2024-03-01T23:59:59Z",timeframe:"1d"})
});
const comparison = await compared.json();
if (!compared.ok || comparison.report?.reports?.length !== 2) throw new Error(JSON.stringify(comparison));
if (comparison.report.reports.some(r=>!r.complete || r.folds.length!==3)) throw new Error("Incomplete comparison");
console.log("Advanced comparison and grid integration passed");
