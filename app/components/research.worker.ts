import {backtest,evaluateCandidates} from "../../lib/strategy/backtest";
import {runAdvanced,type StrategyConfig} from "../../lib/strategy/advanced";
import {walkForward} from "../../lib/strategy/walk-forward";
import type {Candle} from "../../lib/market/types";
type Work={mode:"basic"|"advanced"|"holdout"|"walk";candles:Candle[];fast:number;slow:number;fee:number;slippage:number;config:StrategyConfig};
self.onmessage=(e:MessageEvent<Work>)=>{try{const w=e.data;const result=w.mode==="basic"?backtest(w.candles,w.fast,w.slow,10000,w.fee,w.slippage):w.mode==="advanced"?runAdvanced(w.candles,w.config):w.mode==="holdout"?evaluateCandidates(w.candles,w.fee,w.slippage):walkForward(w.candles,w.fee,w.slippage);self.postMessage({ok:true,result})}catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Research calculation failed"})}};
