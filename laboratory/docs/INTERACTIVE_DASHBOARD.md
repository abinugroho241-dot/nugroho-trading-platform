# Interactive dashboard and Python Research Runner

The Next.js dashboard at `/` accepts a user-provided OHLCV CSV, validates bounded research parameters, invokes the local Python CLI in an isolated temporary directory, and returns a JSON report for comparison, equity visualization and export.

## Run locally

1. Install Node.js 22 and Python 3.11+.
2. Install Python requirements: `python3 -m pip install -e ./laboratory`.
3. Copy `.env.example` to `.env.local`.
4. Set `LAB_ENABLE_RUNNER=true` and set `LAB_RUNNER_TOKEN` to a long random secret.
5. Run `npm install && npm run dev`.
6. Open `http://localhost:3000`, enter the same runner token, upload a CSV with timestamp/open/high/low/close columns and configure a research run.

## Container deployment

Build the root `Dockerfile`. Runner execution is disabled by default. Only enable it on a private network or behind an authenticated reverse proxy, and provide a unique secret:

```bash
docker build -t nugroho-trading-lab .
docker run --rm -p 3000:3000 -e LAB_ENABLE_RUNNER=true -e LAB_RUNNER_TOKEN='YOUR_LONG_RANDOM_SECRET' nugroho-trading-lab
```

Enter that secret in the dashboard. Never commit it to GitHub or expose the service publicly without an access-control layer.

## Runtime constraints

- Uploaded CSV max 4 MB.
- Maximum three strategies per request.
- Maximum 5,000 Monte Carlo simulations.
- Research subprocess hard timeout 45 seconds.
- Temporary uploaded data and outputs are deleted after each request.
- API requires a server-side token and rejects cross-origin requests.
- No broker credentials, live trading or order execution.
- Vercel/Node serverless deployments without a Python interpreter and pandas cannot execute this runner; the endpoint returns an explicit 503. Use the provided container or a secured Node host with Python installed.

The current runner uses baseline long/flat walk-forward research. It does not yet expose advanced execution mode, parameter-grid optimization UI, authenticated multi-user job queues or persistent report history.
