"""Independent research simulator; no broker connectivity.
OHLC is treated as midpoint input when spread_bps is nonzero. Signals at
close execute next open. Stops take precedence over targets when both are
touched intrabar; gaps fill at open. Configured stop-out is an OHLC estimate,
not an intrabar broker sequence. Borrow, funding, liquidity and partial fills
are not modeled.
"""
import math
import pandas as pd
from trading_lab.risk import position_size
from trading_lab.xau_contract import size_trade

def simulate(bars, targets, *, capital=10000., risk_fraction=.01,
             max_exposure=1., stop_fraction=.02, take_fraction=.04,
             fee_bps=10., slippage_bps=5., spread_bps=0., contract=None, quoted_bars=False):
    params=(capital,risk_fraction,max_exposure,stop_fraction,take_fraction,fee_bps,slippage_bps,spread_bps)
    per_side_cost_bps=fee_bps+slippage_bps+spread_bps/2
    if (not all(math.isfinite(x) for x in params) or capital<=0
            or not 0<risk_fraction<=1 or not 0<max_exposure<=1
            or not 0<stop_fraction<1 or not 0<take_fraction<1
            or not 0<=fee_bps<10000 or not 0<=slippage_bps<10000
            or not 0<=spread_bps<10000 or per_side_cost_bps>=10000):
        raise ValueError("Invalid parameters")
    if bars.empty or not bars.index.equals(targets.index) or not targets.isin([-1,0,1]).all():
        raise ValueError("Invalid targets")
    ts=pd.to_datetime(bars.timestamp,utc=True)
    if ts.isna().any() or ts.duplicated().any() or not ts.is_monotonic_increasing:
        raise ValueError("Invalid chronology")
    for o,h,l,c in bars[['open','high','low','close']].itertuples(index=False,name=None):
        if not all(math.isfinite(x) and x>0 for x in (o,h,l,c)) or h<max(o,c) or l>min(o,c):
            raise ValueError("Invalid OHLC")
    if quoted_bars:
        if spread_bps:
            raise ValueError("Quoted bars already include the spread")
        for field in ("open", "high", "low", "close"):
            for prefix in ("bid", "ask"):
                if f"{prefix}_{field}" not in bars:
                    raise ValueError("Both bid and ask OHLC are required")
            if (bars[f"ask_{field}"] < bars[f"bid_{field}"]).any():
                raise ValueError("Crossed bid/ask bar")
        for prefix in ("bid", "ask"):
            columns = [f"{prefix}_{field}" for field in ("open", "high", "low", "close")]
            for o, h, l, c in bars[columns].itertuples(index=False, name=None):
                if not all(math.isfinite(x) and x > 0 for x in (o,h,l,c)) or h < max(o,c) or l > min(o,c):
                    raise ValueError("Invalid quoted OHLC")
    fee,slip,half_spread=fee_bps/10000,slippage_bps/10000,spread_bps/20000
    if contract is not None:
        required={"contract_size","min_lot","lot_step","leverage"}
        optional={"stop_out_level_percent", "max_lot", "volume_limit"}
        if (not isinstance(contract,dict) or not required.issubset(contract)
                or set(contract)-required-optional):
            raise ValueError("Contract requires contract_size, min_lot, lot_step, and leverage")
        if any(isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v)
               for v in contract.values()):
            raise ValueError("Contract values must be finite")
        if "stop_out_level_percent" in contract and not 0<=contract["stop_out_level_percent"]<100:
            raise ValueError("Stop-out level must be between 0 and 100 percent")
    cash=float(capital)
    side=0
    qty=entry=stop=take=entry_fee=0.
    entry_lots=margin_required=0.
    trades=[]
    equity=[]
    def exit_bar(bar, position):
        if quoted_bars:
            prefix = "bid" if position == 1 else "ask"
            return tuple(getattr(bar, f"{prefix}_{field}") for field in ("open", "high", "low", "close"))
        return bar.open, bar.high, bar.low, bar.close

    def exit_trade(raw,reason,timestamp):
        nonlocal cash,side,qty,entry_lots,margin_required
        price=raw*(1-side*(slip+half_spread))
        pnl=side*qty*(price-entry)-qty*price*fee
        cash+=pnl
        trades.append(dict(side=side,quantity=qty,lots=entry_lots if contract else None,
                           margin_required=margin_required if contract else None,entry=entry,exit=price,
                           pnl=pnl-entry_fee,reason=reason,timestamp=str(timestamp)))
        side=0
        qty=0.
        entry_lots=margin_required=0.
    def stop_out_trigger():
        if not contract or "stop_out_level_percent" not in contract or not side or qty<=0 or margin_required<=0:
            return None
        threshold=margin_required*contract["stop_out_level_percent"]/100
        # Equity is marked at the executable bid for longs and ask for shorts.
        mark_factor=1-side*half_spread
        trigger_quote = entry + (threshold - cash) / (side * qty)
        return trigger_quote / mark_factor
    for i,b in enumerate(bars.itertuples(index=False)):
        target=int(targets.iloc[i-1]) if i else 0
        if side:
            exit_open, exit_high, exit_low, exit_close = exit_bar(b, side)
            quote_factor=1-side*half_spread
            stop_mid=stop/quote_factor
            take_mid=take/quote_factor
            trigger=stop_out_trigger()
            stop_gap=side*(exit_open-stop_mid)<=0
            take_gap=side*(exit_open-take_mid)>=0
            stop_out_gap=trigger is not None and side*(exit_open-trigger)<=0
            stop_out_first=(stop_out_gap and
                            (not stop_gap or (trigger>stop_mid if side==1 else trigger<stop_mid)))
            if stop_out_first:
                exit_trade(exit_open,"stop_out_gap",ts.iloc[i])
            elif stop_gap:
                exit_trade(exit_open,"stop_gap",ts.iloc[i])
            elif take_gap:
                exit_trade(exit_open,"take_gap",ts.iloc[i])
            elif target!=side:
                exit_trade(exit_open,"signal",ts.iloc[i])
        # No re-entry on a bar where an existing position exited at open.
        exited=bool(trades and trades[-1]["timestamp"]==str(ts.iloc[i]))
        if not side and target and cash>0 and not exited:
            side=target
            open_price = (b.ask_open if side == 1 else b.bid_open) if quoted_bars else b.open
            entry=open_price*(1+side*(slip+half_spread))
            stop=entry*(1-side*stop_fraction)
            take=entry*(1+side*take_fraction)
            if contract is None:
                qty=position_size(cash,entry,stop,risk_fraction=risk_fraction,
                                  max_exposure=max_exposure,cost_bps=per_side_cost_bps)["quantity"]
            else:
                sizing=size_trade(cash,entry,stop,
                                  **{key:contract[key] for key in ("contract_size","min_lot","lot_step","leverage","max_lot","volume_limit") if key in contract},
                                  risk_fraction=risk_fraction,
                                  roundtrip_cost_per_oz=entry*(2*(fee+slip)+2*half_spread))
                entry_lots=sizing["lots"]
                margin_required=sizing.get("margin",0.)
                qty=entry_lots*contract["contract_size"]
                if qty<=0:
                    side=0
            if not math.isfinite(qty) or qty<=0:
                side=0
                qty=0.
            if qty>0:
                entry_fee=qty*entry*fee
                cash-=entry_fee
        if side:
            exit_open, exit_high, exit_low, exit_close = exit_bar(b, side)
            trigger=stop_out_trigger()
            if trigger is not None and (side*(exit_open-trigger)<=0):
                exit_trade(exit_open,"stop_out_gap",ts.iloc[i])
        if side:
            quote_factor=1-side*half_spread
            stop_mid=stop/quote_factor
            take_mid=take/quote_factor
            stop_hit=exit_low<=stop_mid if side==1 else exit_high>=stop_mid
            take_hit=exit_high>=take_mid if side==1 else exit_low<=take_mid
            trigger=stop_out_trigger()
            stop_out_hit=(trigger is not None and
                          (exit_low<=trigger if side==1 else exit_high>=trigger))
            stop_out_first=(stop_out_hit and
                            (trigger>stop_mid if side==1 else trigger<stop_mid))
            if stop_out_first:
                exit_trade(trigger,"stop_out",ts.iloc[i])
            elif stop_hit:
                exit_trade(stop_mid,"stop",ts.iloc[i])
            elif stop_out_hit:
                exit_trade(trigger,"stop_out",ts.iloc[i])
            elif take_hit:
                exit_trade(take_mid,"take",ts.iloc[i])
        liquidation_close=exit_close*(1-side*half_spread) if side else b.close
        equity.append(cash+side*qty*(liquidation_close-entry))
    curve=pd.Series(equity,index=ts,name="equity")
    return {"equity":curve,"trades":trades,"open_side":side,
            "net_profit":float(curve.iloc[-1]-capital),
            "contract_model":("lot_sizing_with_initial_margin_cap_and_configured_stop_out"
                              if contract and "stop_out_level_percent" in contract else
                              "lot_sizing_with_initial_margin_cap" if contract else None),
            "quote_model":"observed_bid_ask_ohlc" if quoted_bars else "midpoint_fixed_spread",
            "scope":("research_only_configured_ohlc_stop_out_intrabar_order_approximate"
                     if contract and "stop_out_level_percent" in contract else
                     "research_only_margin_liquidation_not_modeled" if contract else
                     "research_only_no_margin_model")}
