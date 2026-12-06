import unittest
import pandas as pd
from trading_lab.execution import simulate

class ExecutionTests(unittest.TestCase):
    def bars(self, rows):
        b=pd.DataFrame(rows,columns=["open","high","low","close"])
        b["timestamp"]=pd.date_range("2024-01-01",periods=len(b),tz="UTC")
        return b
    def run_case(self, rows, signals, **kwargs):
        return simulate(self.bars(rows),pd.Series(signals),fee_bps=0,slippage_bps=0,**kwargs)
    def test_long_stop_first(self):
        r=self.run_case([(100,100,100,100),(100,105,97,101)],[1,0])
        self.assertEqual(r["trades"][0]["reason"],"stop")
        self.assertAlmostEqual(r["net_profit"],-100)
    def test_short_take(self):
        r=self.run_case([(100,100,100,100),(100,101,95,96)],[-1,0])
        self.assertEqual(r["trades"][0]["reason"],"take")
        self.assertAlmostEqual(r["net_profit"],200)
    def test_gap(self):
        r=self.run_case([(100,100,100,100),(100,101,99,100),(90,91,89,90)],[1,1,0])
        self.assertEqual(r["trades"][0]["reason"],"stop_gap")
        self.assertAlmostEqual(r["net_profit"],-500)
    def test_last_signal_no_execution(self):
        r=self.run_case([(100,100,100,100),(100,100,100,100)],[0,1])
        self.assertEqual(r["trades"],[])
        self.assertEqual(r["open_side"],0)
    def test_fees(self):
        b=self.bars([(100,100,100,100)]*3)
        r=simulate(b,pd.Series([1,0,0]),fee_bps=10,slippage_bps=0)
        t=r["trades"][0]
        self.assertAlmostEqual(r["net_profit"],-t["quantity"]*.2)
        self.assertAlmostEqual(t["pnl"],r["net_profit"])
    def test_spread_charged_on_both_sides_and_marked_to_liquidation(self):
        b=self.bars([(100,100,100,100)]*3)
        r=simulate(b,pd.Series([1,0,0]),fee_bps=0,slippage_bps=0,spread_bps=20)
        t=r["trades"][0]
        self.assertAlmostEqual(t["entry"],100.1)
        self.assertAlmostEqual(t["exit"],99.9)
        self.assertAlmostEqual(r["net_profit"],-t["quantity"]*.2)
        short=simulate(b,pd.Series([-1,0,0]),fee_bps=0,slippage_bps=0,spread_bps=20)
        self.assertAlmostEqual(short["trades"][0]["entry"],99.9)
        self.assertAlmostEqual(short["trades"][0]["exit"],100.1)
    def test_invalid_spread_rejected(self):
        for spread in (-1,10000,float("inf")):
            b=self.bars([(100,100,100,100)]*2)
            with self.subTest(spread=spread), self.assertRaises(ValueError):
                simulate(b,pd.Series([1,0]),spread_bps=spread)
        b=self.bars([(100,100,100,100)]*2)
        with self.assertRaises(ValueError):
            simulate(b,pd.Series([1,0]),fee_bps=9000,slippage_bps=1000)
    def test_risk_sizing_counts_entry_and_exit_costs(self):
        b=self.bars([(100,100,100,100)]*3)
        base=simulate(b,pd.Series([1,0,0]),fee_bps=0,slippage_bps=0)
        costly=simulate(b,pd.Series([1,0,0]),fee_bps=100,slippage_bps=50,spread_bps=100)
        self.assertLess(costly["trades"][0]["quantity"],base["trades"][0]["quantity"])

    def test_contract_volume_limit_caps_single_open_position(self):
        b=self.bars([(2500,2500,2500,2500)]*4)
        contract={"contract_size":100,"min_lot":.01,"lot_step":.01,
                  "leverage":2000,"max_lot":.03,"volume_limit":.02}
        r=simulate(b,pd.Series([1,0,0,0]),capital=250,risk_fraction=.5,
                   stop_fraction=.02,take_fraction=.9,contract=contract)
        self.assertEqual(r["trades"][0]["lots"],.02)
        contract["max_lot"]=.01
        capped=simulate(b,pd.Series([1,0,0,0]),capital=250,risk_fraction=.5,
                        stop_fraction=.02,take_fraction=.9,contract=contract)
        self.assertEqual(capped["trades"][0]["lots"],.01)
    def test_midpoint_spread_moves_long_stop_trigger_and_fill(self):
        rows=[(100,100,100,100),(100,100,98.14,99)]
        r=self.run_case(rows,[1,1],spread_bps=20,stop_fraction=.02,take_fraction=.9)
        trade=r["trades"][0]
        self.assertEqual(trade["reason"],"stop")
        self.assertAlmostEqual(trade["exit"],trade["entry"]*(1-.02))
    def test_midpoint_spread_prevents_long_take_on_mid_only_cross(self):
        rows=[(100,100,100,100),(100,102.15,99,102.0)]
        r=self.run_case(rows,[1,1],spread_bps=20,stop_fraction=.9,take_fraction=.02)
        self.assertEqual(r["trades"],[])
        self.assertEqual(r["open_side"],1)
    def test_midpoint_spread_moves_short_stop_trigger_and_fill(self):
        rows=[(100,100,100,100),(100,101.85,99,100)]
        r=self.run_case(rows,[-1,-1],spread_bps=20,stop_fraction=.02,take_fraction=.9)
        trade=r["trades"][0]
        self.assertEqual(trade["reason"],"stop")
        self.assertAlmostEqual(trade["exit"],trade["entry"]*(1+.02))
    def test_midpoint_spread_prevents_short_take_on_mid_only_cross(self):
        rows=[(100,100,100,100),(100,101,97.85,98)]
        r=self.run_case(rows,[-1,-1],spread_bps=20,stop_fraction=.9,take_fraction=.02)
        self.assertEqual(r["trades"],[])
        self.assertEqual(r["open_side"],-1)
    def test_contract_size_and_margin_cap(self):
        r=self.run_case([(100,100,100,100)]*3,[1,0,0],capital=1000,
                        risk_fraction=.5,stop_fraction=.02,
                        contract={"contract_size":1,"min_lot":.01,"lot_step":.01,"leverage":1})
        self.assertEqual(len(r["equity"]),3)
        trade=r["trades"][0]
        self.assertEqual(trade["lots"],10)
        self.assertEqual(trade["quantity"],10)
        self.assertLessEqual(trade["margin_required"],1000)
        self.assertEqual(r["contract_model"],"lot_sizing_with_initial_margin_cap")
    def test_contract_minimum_lot_infeasible(self):
        r=self.run_case([(100,100,100,100)]*3,[1,0,0],capital=100,
                        risk_fraction=.01,stop_fraction=.02,
                        contract={"contract_size":100,"min_lot":.01,"lot_step":.01,"leverage":100})
        self.assertEqual(r["trades"],[])
        self.assertEqual(len(r["equity"]),3)
    def test_contract_long_stop_out(self):
        rows=[(100,100,100,100),(100,100,100,100),(100,100,15,80)]
        r=self.run_case(rows,[1,1,1],capital=1000,risk_fraction=1,
                        stop_fraction=.9,take_fraction=.9,
                        contract={"contract_size":1,"min_lot":.01,"lot_step":.01,
                                  "leverage":1,"stop_out_level_percent":20})
        self.assertEqual(r["trades"][0]["reason"],"stop_out")
        self.assertAlmostEqual(r["trades"][0]["exit"],20)
        self.assertAlmostEqual(r["equity"].iloc[-1],200)
    def test_contract_short_stop_out(self):
        rows=[(100,100,100,100),(100,100,100,100),(100,185,100,180)]
        r=self.run_case(rows,[-1,-1,-1],capital=1000,risk_fraction=1,
                        stop_fraction=.9,take_fraction=.9,
                        contract={"contract_size":1,"min_lot":.01,"lot_step":.01,
                                  "leverage":1,"stop_out_level_percent":20})
        self.assertEqual(r["trades"][0]["reason"],"stop_out")
        self.assertAlmostEqual(r["trades"][0]["exit"],180)
        self.assertAlmostEqual(r["equity"].iloc[-1],200)
    def test_contract_stop_out_gap_fills_at_open(self):
        rows=[(100,100,100,100),(100,100,100,100),(15,16,14,15)]
        r=self.run_case(rows,[1,1,1],capital=1000,risk_fraction=1,
                        stop_fraction=.9,take_fraction=.9,
                        contract={"contract_size":1,"min_lot":.01,"lot_step":.01,
                                  "leverage":1,"stop_out_level_percent":20})
        self.assertEqual(r["trades"][0]["reason"],"stop_out_gap")
        self.assertAlmostEqual(r["trades"][0]["exit"],15)
    def test_invalid_stop_out_level_rejected(self):
        for level in (-1,100,True,float("nan")):
            contract={"contract_size":100,"min_lot":.01,"lot_step":.01,
                      "leverage":100,"stop_out_level_percent":level}
            with self.subTest(level=level), self.assertRaises(ValueError):
                self.run_case([(100,100,100,100)]*2,[1,1],contract=contract)
    def test_zero_quantity_does_not_leave_phantom_position(self):
        price=1e150
        r=self.run_case([(price,price,price,price)]*3,[1,0,0],capital=1e-320)
        self.assertEqual(r["trades"],[])
        self.assertEqual(r["open_side"],0)
        self.assertTrue((r["equity"]==1e-320).all())
    def test_incomplete_contract_rejected(self):
        with self.assertRaises(ValueError):
            self.run_case([(100,100,100,100)]*2,[1,0],contract={"contract_size":100})

    def test_spread_stop_out_equity_equals_configured_threshold(self):
        contract = dict(contract_size=1, min_lot=.01, lot_step=.01, leverage=1,
                        stop_out_level_percent=50)
        for side, extreme in [(1, (100, 100, 42, 80)), (-1, (100, 158, 100, 120))]:
            with self.subTest(side=side):
                result = self.run_case([(100,100,100,100)] * 2 + [extreme],
                                       [side] * 3, capital=1000, risk_fraction=1,
                                       stop_fraction=.9, take_fraction=.9,
                                       spread_bps=200, contract=contract)
                trade = result["trades"][0]
                self.assertEqual(trade["reason"], "stop_out")
                self.assertAlmostEqual(result["equity"].iloc[-1], trade["margin_required"] / 2)

    def test_floating_quotes_execute_on_opposite_sides(self):
        bars = self.bars([(100, 100, 100, 100)] * 3)
        for field in ("open", "high", "low", "close"):
            bars["bid_" + field] = [99.9, 99.8, 99.5]
            bars["ask_" + field] = [100.1, 100.2, 100.5]
        for side, entry, exit_price in [(1, 100.2, 99.5), (-1, 99.8, 100.5)]:
            result = simulate(bars, pd.Series([side, 0, 0]), fee_bps=0,
                              slippage_bps=0, quoted_bars=True)
            trade = result["trades"][0]
            self.assertEqual((trade["entry"], trade["exit"]), (entry, exit_price))
            self.assertAlmostEqual(result["net_profit"], trade["quantity"] * side * (exit_price-entry))
        bars.loc[2, "ask_open"] = 98
        with self.assertRaisesRegex(ValueError, "Crossed"):
            simulate(bars, pd.Series([1,0,0]), quoted_bars=True)
