# Interactive dashboard and Python Research Runner

The Next.js dashboard at `/` accepts a user-provided OHLCV CSV, validates bounded research parameters, invokes the local Python CLI in an isolated temporary directory, and returns a JSON report for comparison, equity visualization and export.

## Run locally

1. Install Node.js 22 and Python 3.11+.
2. Install Python requirements: `python3 -m pip install -e ./laboratory`.
3. Copy `.env.example` to `.env.local` and set `LAB_ENABLE_RUNNER=true`.
4. Run `npm install && npm run dev`.
5. Open `http://localhost:3000`, upload a CSV with timestamp/open/high/low/close columns and configure a research run.

## Container deployment

Build and run the root `Dockerfile`. It installs Node and a dedicated Python virtual environment with pandas. The API endpoint is guarded by `LAB_ENABLE_RUNNER=true`; keep it behind authentication or an access-controlled deployment before exposing it publicly.

## Runtime constraints

- Uploaded CSV max 4 MB.
- Maximum three strategies per request.
- Maximum 5,000 Monte Carlo simulations.
- Research subprocess hard timeout 45 seconds.
- Temporary uploaded data and outputs are deleted after each request.
- No broker credentials, live trading or order execution.
- Vercel/Node serverless deployments without a Python interpreter and pandas cannot execute this runner; the endpoint returns an explicit 503. Use the provided container or a secured Node host with Python installed.

The current runner uses baseline long/flat walk-forward research. It does not yet expose advanced execution mode, parameter-grid optimization UI, authenticated multi-user job queues or persistent report history.
