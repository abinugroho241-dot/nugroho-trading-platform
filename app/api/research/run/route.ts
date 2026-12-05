import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const runtime = "nodejs";
export const maxDuration = 60;

type RunRequest = {
  csv?: string; strategies?: string[]; mode?: string; optimize?: boolean;
  trainSize?: number; testSize?: number; simulations?: number;
  capital?: number; feeBps?: number; slippageBps?: number;
  asOf?: string; symbol?: string; market?: string; timeframe?: string;
  momentumLookback?: number; smaFast?: number; smaSlow?: number;
};
const integer = (n: unknown, min: number, max: number): n is number =>
  Number.isInteger(n) && Number(n) >= min && Number(n) <= max;
const finite = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;

function runPython(python: string, cwd: string, config: string, output: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(python, ["-m", "trading_lab.cli", config, output], {
      cwd, env: { ...process.env, PYTHONPATH: cwd }, stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-12000); });
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Research run exceeded 45 seconds.")); }, 45000);
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("close", code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.includes("No such file or directory") ? "Python runtime or dependency unavailable." : (stderr || `Research runner exited with code ${code}.`)));
    });
  });
}

export async function POST(request: Request) {
  if (process.env.LAB_ENABLE_RUNNER !== "true")
    return Response.json({ error: "Python Research Runner is disabled. Configure it on a secured Node server." }, { status: 503 });
  const expectedToken = process.env.LAB_RUNNER_TOKEN || "";
  const suppliedToken = request.headers.get("x-lab-token") || "";
  const expectedBytes = Buffer.from(expectedToken);
  const suppliedBytes = Buffer.from(suppliedToken);
  if (!expectedToken)
    return Response.json({ error: "Runner is not configured: LAB_RUNNER_TOKEN is missing." }, { status: 503 });
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes))
    return Response.json({ error: "Runner access token is invalid." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json({ error: "Cross-origin request rejected." }, { status: 403 });
  let body: RunRequest;
  try { body = await request.json(); }
  catch { return Response.json({ error: "Request must be valid JSON." }, { status: 400 }); }
  if (typeof body.csv !== "string" || body.csv.length < 40 || body.csv.length > 4_000_000)
    return Response.json({ error: "Upload a CSV between 40 bytes and 4 MB." }, { status: 400 });
  const strategies = body.strategies ?? ["momentum"];
  if (!Array.isArray(strategies) || strategies.length < 1 || strategies.length > 3 ||
      strategies.some(s => !["buy_and_hold", "momentum", "sma_cross"].includes(s)))
    return Response.json({ error: "Choose one to three supported strategies." }, { status: 400 });
  const trainSize = body.trainSize ?? 500, testSize = body.testSize ?? 100;
  const simulations = body.simulations ?? 500, capital = body.capital ?? 10000;
  const feeBps = body.feeBps ?? 10, slippageBps = body.slippageBps ?? 5;
  const momentumLookback = body.momentumLookback ?? 20, smaFast = body.smaFast ?? 10, smaSlow = body.smaSlow ?? 30;
  if (!integer(trainSize, 20, 10000) || !integer(testSize, 5, 5000) ||
      !integer(simulations, 10, 5000) || !finite(capital, 1, 1e9) ||
      !finite(feeBps, 0, 500) || !finite(slippageBps, 0, 500) ||
      !integer(momentumLookback, 1, 500) || !integer(smaFast, 1, 250) ||
      !integer(smaSlow, 2, 500) || smaFast >= smaSlow)
    return Response.json({ error: "One or more research parameters are outside supported limits." }, { status: 400 });
  if (!body.asOf || !Number.isFinite(Date.parse(body.asOf)))
    return Response.json({ error: "Provide a valid as-of date for uploaded market data." }, { status: 400 });
  const mode = body.mode ?? "baseline";
  if (!["baseline","advanced_batch","comparison"].includes(mode)) return Response.json({error:"Invalid mode"},{status:400});
  const grids: Record<string, Record<string, number[]>> = {};
  for (const strategy of strategies) {
    if (strategy === "momentum") grids[strategy] = { lookback: body.optimize ? [...new Set([Math.max(1,Math.floor(momentumLookback/2)),momentumLookback,Math.min(500,momentumLookback*2)])] : [momentumLookback] };
    else if (strategy === "sma_cross") grids[strategy] = { fast: body.optimize ? [...new Set([Math.max(1,Math.floor(smaFast/2)),smaFast])] : [smaFast], slow: body.optimize ? [...new Set([smaSlow,Math.min(500,smaSlow*2)])] : [smaSlow] };
    else grids[strategy] = {};
  }
  const root = path.resolve(process.cwd(), "laboratory");
  const work = await mkdtemp(path.join(tmpdir(), "ntp-research-"));
  try {
    const config = {
      data_path: path.join(work, "input.csv"),
      data: { as_of: body.asOf, symbol: (body.symbol || "CUSTOM").slice(0, 24),
        market: (body.market || "custom").slice(0, 32), source: "user_uploaded_csv",
        timeframe: body.timeframe || "1d" },
      mode,
      experiments: grids,
      research: { train_size: trainSize, test_size: testSize, simulations,
        capital, fee_bps: feeBps, slippage_bps: slippageBps },
    };
    await writeFile(path.join(work, "input.csv"), body.csv, "utf8");
    const configPath = path.join(work, "config.json");
    const outputPath = path.join(work, "output");
    await writeFile(configPath, JSON.stringify(config), "utf8");
    await runPython(process.env.LAB_PYTHON_BIN || "python3", root, configPath, outputPath);
    const report = JSON.parse(await readFile(path.join(outputPath, "report.json"), "utf8"));
    return Response.json({ ok: true, report });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown research runner error.";
    const unavailable = message.includes("ENOENT") || message.includes("Python runtime");
    return Response.json({ error: unavailable ? "Python runtime unavailable. Install Python 3.11+, pandas and the laboratory package on this server." : message }, { status: unavailable ? 503 : 422 });
  } finally { await rm(work, { recursive: true, force: true }); }
}
