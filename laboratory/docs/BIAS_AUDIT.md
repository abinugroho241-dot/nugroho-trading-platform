# Bias audit and release gates

- Signal timing: targets use historical bars and execute at the next open; verify prefix invariance and next-open tests.
- Selection: optimize on train only, then evaluate independent chronological OOS folds. Repeated OOS inspection can still overfit; reserve an untouched final holdout.
- Capital: folds reset; never concatenate equity as a continuous portfolio.
- Costs: modeled fees and slippage; advanced stop-first ambiguity is conservative, but intrabar ordering is unknown.
- Market labels are metadata, not exchange calendars, corporate actions, futures rolls, funding or borrow models. Synthetic market smoke tests do not certify real data.
- Survivorship, delisting, point-in-time constituents, adjusted prices and 20-year coverage remain unverified.
- Release gate: green Python, API and browser CI on same head; real dataset provenance and coverage; independent security and bias review. Do not claim full acceptance until these pass.
