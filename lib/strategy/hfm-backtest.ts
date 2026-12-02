import {inspectPineInputs} from "../indicators/pine-parameters.ts";
import type {InputValues} from "../indicators/saved-library";
export type BrokerCosts={lot:number;spread:number;slippage:number;commissionPerLotSide:number;overnightPerLot:number};
export const HFM_XAU={contractSize:100,tickSize:0.01,minLot:0.01,maxLot:60,step:0.01,minSpread:0.32,source:"https://www.hfm.com/int/id/trading-instruments/single-product?symbol=XAUUSD"} as const;
export const HFM_DEFAULT:BrokerCosts={lot:0.01,spread:0.32,slippage:0,commissionPerLotSide:0,overnightPerLot:0};
export type AuditTrade={direction:"long"|"short";entryTime:number;exitTime:number;entryPrice:number;exitPrice:number;qty:number;profit:number};
export function validateBrokerCosts(c:BrokerCosts){
 if(!Number.isFinite(c.lot)||c.lot<0.01||c.lot>60||Math.abs(c.lot*100-Math.round(c.lot*100))>1e-7)throw Error("Lot HFM XAU/USD harus 0,01–60 dengan kelipatan 0,01.");
 if(![c.spread,c.slippage,c.commissionPerLotSide,c.overnightPerLot].every(v=>Number.isFinite(v)&&v>=0&&v<=100000))throw Error("Biaya broker tidak valid.");
}
export function supportsHfmLot(source:string){
 return inspectPineInputs(source).some(p=>p.key==="lotSize"&&p.type==="float")&&/^\s*tradeQty\s*=\s*lotSize\s*\*\s*100(?:\.0+)?\s*(?:\/\/[^\n]*)?$/m.test(source)&&/\bstrategy\.entry\s*\([^\n]*\bqty\s*=\s*tradeQty\b/.test(source);
}
export function hfmInputs(source:string,inputs:InputValues,costs:BrokerCosts):InputValues{
 validateBrokerCosts(costs);
 if(!supportsHfmLot(source))throw Error("Preset lot HFM memerlukan input lotSize dan tradeQty = lotSize * 100 dengan qty=tradeQty. Strategi tidak dimodifikasi otomatis.");
 return {...inputs,lotSize:costs.lot};
}
export function costReport(trades:AuditTrade[],c:BrokerCosts,initial:number){
 validateBrokerCosts(c);
 if(!Number.isFinite(initial)||initial<=0)throw Error("Modal simulasi tidak valid");
 let gross=0,spreadCost=0,slippageCost=0,commission=0,overnight=0,net=0,peak=initial,dd=0,wins=0,losses=0,breakeven=0,gp=0,gl=0;
 const rows=trades.map(t=>{
  if(!["long","short"].includes(t.direction)||![t.entryTime,t.exitTime,t.entryPrice,t.exitPrice,t.qty,t.profit].every(Number.isFinite)||t.qty<=0||t.exitTime<t.entryTime)throw Error("INVALID_AUDIT_TRADE");
  if(Math.abs(t.qty-c.lot*HFM_XAU.contractSize)>1e-6)throw Error("Ukuran fill berbeda dari lot HFM. Audit biaya fixed-lot dihentikan.");
  const actualGross=(t.exitPrice-t.entryPrice)*t.qty*(t.direction==="long"?1:-1);
  if(Math.abs(actualGross-t.profit)>1e-5*Math.max(1,Math.abs(actualGross)))throw Error("P/L gross runtime tidak sesuai ledger; tidak menerapkan biaya dua kali.");
  const s=c.spread*t.qty,l=2*c.slippage*t.qty,k=2*c.commissionPerLotSide*c.lot;
  // UTC date crossings are scenario proxy only, not HFM rollover calendar.
  const days=Math.floor(t.exitTime/86400)-Math.floor(t.entryTime/86400);
  const o=c.overnightPerLot*c.lot*days;
  const pnl=actualGross-s-l-k-o;
  gross+=actualGross;spreadCost+=s;slippageCost+=l;commission+=k;overnight+=o;net+=pnl;
  if(pnl>1e-8){wins++;gp+=pnl}else if(pnl< -1e-8){losses++;gl-=pnl}else breakeven++;
  const balance=initial+net;peak=Math.max(peak,balance);dd=Math.max(dd,peak-balance);
  return {...t,gross:actualGross,spreadCost:s,slippageCost:l,commission:k,overnight:o,pnl,balance};
 });
 return {lot:c.lot,initial,closedTrades:trades.length,gross,spreadCost,slippageCost,commission,overnight,net,totalCosts:spreadCost+slippageCost+commission+overnight,winRate:trades.length?100*wins/trades.length:null,wins,losses,breakeven,profitFactor:gl>0?gp/gl:null,expectancy:trades.length?net/trades.length:null,closedDrawdown:dd,rows,costs:c,model:"Post-fill cost sensitivity; fixed reference fills. Spread round-trip, slippage each side, commission each side, UTC-date overnight proxy. No HFM bid/ask triggers, margin, stop-out or open position mark-to-market."};
}
