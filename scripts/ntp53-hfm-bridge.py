"""Read-only MT5 data bridge for an already logged-in HFM terminal.
No password collection, trade orders, or credential export. Requires MetaTrader5 Python package on Windows.
Run on the same owner-controlled host as scripts/ntp53-monitor.mjs.
"""
import json, os, time, pathlib, datetime
import MetaTrader5 as mt5
symbol=os.environ.get("NTP_MT5_SYMBOL","XAUUSD")
target=pathlib.Path(os.environ["NTP_FEED_FILE"])
target.parent.mkdir(parents=True,exist_ok=True)
if not mt5.initialize():
    raise SystemExit("MT5 initialization failed; an authenticated terminal is required")
try:
    account=mt5.account_info()
    if not account or "hfm" not in account.server.lower() and "hotforex" not in account.server.lower():
        raise SystemExit("Expected HFM account server; verify broker identity")
    if not mt5.symbol_select(symbol,True): raise SystemExit("Invalid broker symbol")
    while True:
        rates=mt5.copy_rates_from_pos(symbol,mt5.TIMEFRAME_M1,1,12000)
        now=time.time()
        if rates is not None and len(rates):
            bars=[]
            for r in rates:
                ts=int(r["time"])
                if ts%60 or ts+60>now: continue
                bars.append(dict(date=datetime.datetime.fromtimestamp(ts,datetime.timezone.utc).isoformat().replace("+00:00","Z"),open=float(r["open"]),high=float(r["high"]),low=float(r["low"]),close=float(r["close"]),volume=None))
            data=dict(provider="hfm-mt5",symbol="XAU/USD",interval="1min",generatedAt=int(now*1000),candles=bars)
            tmp=target.with_suffix(".tmp")
            tmp.write_text(json.dumps(data,separators=(",",":")),encoding="utf-8")
            os.replace(tmp,target)
        time.sleep(20)
finally:
    mt5.shutdown()
