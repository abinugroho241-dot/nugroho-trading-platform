import type { Candle } from "../market/types";
import { backtest } from "./backtest.ts";
export function walkForward(c:Candle[],fee=10,slippage=5) {
  const trainSize=45,testSize=25,params=[[3,5],[3,8],[5,10],[5,15]];
  const folds=[];
  for(let start=0;start+trainSize+testSize<=c.length;start+=testSize){
    const training=c.slice(start,start+trainSize),test=c.slice(start+trainSize,start+trainSize+testSize);
    const ranked=params.map(([fast,slow])=>({fast,slow,r:backtest(training,fast,slow,10000,fee,slippage)})).sort((a,b)=>b.r.totalReturnPct-a.r.totalReturnPct);
    const best=ranked[0],candidate=backtest(test,best.fast,best.slow,10000,fee,slippage),baseline=backtest(test,5,10,10000,fee,slippage);
    folds.push({trainingStart:training[0].date,trainingEnd:training.at(-1)!.date,testStart:test[0].date,testEnd:test.at(-1)!.date,fast:best.fast,slow:best.slow,trades:candidate.trades.length,candidateReturnPct:candidate.totalReturnPct,baselineReturnPct:baseline.totalReturnPct});
  }
  if(folds.length<2)throw Error("At least 95 daily observations required for two independent folds");
  return {folds,method:"ROLLING_TRAIN_45_TEST_25",candidateMeanPct:folds.reduce((s,x)=>s+x.candidateReturnPct,0)/folds.length,baselineMeanPct:folds.reduce((s,x)=>s+x.baselineReturnPct,0)/folds.length,approval:"REQUIRED",limitation:"Small samples; fold equity resets, not compounded trading returns"};
}
