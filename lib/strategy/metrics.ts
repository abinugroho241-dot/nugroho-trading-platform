import type { Result } from "./backtest";
import type { Candle } from "../market/types";
export function metrics(r:Result,c:Candle[]) {
  const daily=new Map<string,number>();for(const x of r.equity)daily.set(x.date.slice(0,10),x.value);
  const dayEquity=[...daily.values()];const returns=dayEquity.slice(1).map((x,i)=>dayEquity[i]>0?x/dayEquity[i]-1:0);
  const avg=returns.length?returns.reduce((s,x)=>s+x,0)/returns.length:0;
  const sd=returns.length>1?Math.sqrt(returns.reduce((s,x)=>s+(x-avg)**2,0)/(returns.length-1)):0;
  const downside=returns.length?Math.sqrt(returns.reduce((s,x)=>s+Math.min(0,x)**2,0)/returns.length):0;
  const wins=r.trades.filter(x=>x.pnl>0),losses=r.trades.filter(x=>x.pnl<0);
  const gain=wins.length?wins.reduce((s,x)=>s+x.pnl,0)/wins.length:null,loss=losses.length?losses.reduce((s,x)=>s-x.pnl,0)/losses.length:null;
  const days=c.length>1?(Date.parse(c.at(-1)!.date)-Date.parse(c[0].date))/86400000:0;
  return {annualizedReturnPct:days>=365&&r.final>0?(Math.pow(r.final/r.initial,365.25/days)-1)*100:null,sharpe:sd>0?Math.sqrt(252)*avg/sd:null,sortino:downside>0?Math.sqrt(252)*avg/downside:null,expectancy:r.trades.length?r.trades.reduce((s,x)=>s+x.pnl,0)/r.trades.length:null,riskReward:gain!==null&&loss!==null&&loss>0?gain/loss:null,benchmarkReturnPct:c.length>1?(c.at(-1)!.close/c[0].close-1)*100:null,averageTrade:r.trades.length?r.trades.reduce((s,x)=>s+x.returnPct,0)/r.trades.length:null,assumptions:"Daily closing equity returns (intraday grouped by UTC date), 252 sessions/year, zero risk-free rate, buy-and-hold close benchmark before fees, open positions marked-to-market"};
}
