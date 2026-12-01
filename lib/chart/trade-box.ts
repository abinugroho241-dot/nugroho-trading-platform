export type TradeSide="long"|"short";
export type TradeBox={enabled:boolean;side:TradeSide;entry:number;takeProfit:number;stopLoss:number};
export type TradeBoxMetrics={
  risk:number;reward:number;ratio:number;
  riskPct:number;rewardPct:number;
};

export function validateTradeBox(box:TradeBox):TradeBoxMetrics{
  if(!["long","short"].includes(box.side) ||
    ![box.entry,box.takeProfit,box.stopLoss].every(p=>Number.isFinite(p)&&p>0))
    throw Error("Entry, TP and SL must be positive finite prices.");
  const risk=box.side==="long"?box.entry-box.stopLoss:box.stopLoss-box.entry;
  const reward=box.side==="long"?box.takeProfit-box.entry:box.entry-box.takeProfit;
  if(risk<=0||reward<=0)throw Error(box.side==="long"?
    "LONG: TP must be above Entry, and SL must be below Entry.":
    "SHORT: TP must be below Entry, and SL must be above Entry.");
  return {risk,reward,ratio:reward/risk,riskPct:100*risk/box.entry,rewardPct:100*reward/box.entry};
}
export function suggestedTradeBox(price:number,side:TradeSide="long",riskPct=.5,ratio=2):TradeBox{
  if(!Number.isFinite(price)||price<=0||riskPct<=0||riskPct>=25||ratio<=0)throw Error("Invalid trade box assumptions");
  const risk=price*riskPct/100;
  return {enabled:true,side,entry:price,
    takeProfit:side==="long"?price+ratio*risk:price-ratio*risk,
    stopLoss:side==="long"?price-risk:price+risk};
}
