/**
 * NTP bounded OHLC strategy simulator, integration replacement for
 * @quanttrade/pinescript v1.0.0 strategy module (upstream MIT).
 * Research only. One net position; market and absolute stop/limit orders.
 * No live brokerage execution. Intrabar path is an OHLC assumption.
 */
"use strict";
const finite=x=>typeof x==="number"&&Number.isFinite(x);
const scalar=x=>x&&typeof x.get==="function"?x.get(0):x;
const optional=x=>{x=scalar(x);return finite(x)?x:undefined};
const number=(x,f)=>optional(x)??f;
exports.createStrategyEngine=function(initialCapital){
 let capital=number(initialCapital,100000),balance=capital;
 let onClose=false,defaultQty=1;
 let pos=null,bar={index:-1,open:0,high:0,low:0,close:0,time:0};
 let queued=[],pending=[];
 const trades=[],signals=[],equityCurve=[];
 let gp=0,gl=0;
 const unrealized=()=>pos?(bar.close-pos.price)*pos.qty*(pos.direction==="long"?1:-1):0;
 const signal=(type,id,price)=>signals.push({type,price,timestamp:bar.time,reason:id});
 function closePosition(price,qty,id){
  if(!pos)return;
  const p=pos,q=Math.min(qty,p.qty);
  if(!finite(q)||q<=0||!finite(price))return;
  const profit=(price-p.price)*q*(p.direction==="long"?1:-1);
  trades.push({id,entryId:p.id,exitId:id,direction:p.direction,entryPrice:p.price,
   exitPrice:price,qty:q,profit,entryBar:p.index,exitBar:bar.index,entryTime:p.time,exitTime:bar.time});
  balance+=profit;if(profit>0)gp+=profit;else gl-=profit;
  signal("CLOSE",p.direction==="long"?"BUY EXIT":"SELL EXIT",price);
  if(q>=p.qty){pos=null;pending=pending.filter(o=>o.entry);queued=queued.filter(o=>o.entry)}
  else p.qty-=q;
 }
 function fill(o,price){
  if(!finite(price)||!finite(o.qty)||o.qty<=0)return;
  if(o.entry){
   if(pos&&pos.direction===o.direction)return; // pyramiding=0
   if(pos)closePosition(price,pos.qty,o.id);
   pos={id:o.id,direction:o.direction,price,qty:o.qty,index:bar.index,time:bar.time};
   signal(o.direction==="long"?"BUY":"SELL",o.id,price);
  }else if(pos&&(!o.from||o.from===pos.id)&&o.direction!==pos.direction){
   closePosition(price,o.qty,o.id);
  }
 }
 function stage(o){queued=queued.filter(x=>x.id!==o.id);pending=pending.filter(x=>x.id!==o.id);queued.push(o)}
 function closeOrder(id,qty){
  if(!pos)return;
  stage({id,from:pos.id,direction:pos.direction==="long"?"short":"long",
   qty:Math.min(number(qty,pos.qty),pos.qty),entry:false,type:"market"});
 }
 function crossing(o,a,b){
  if(o.type==="market")return a;
  const p=o.price;if(!finite(p))return undefined;
  const up=o.type==="stop"?o.direction==="long":o.direction==="short";
  if(up?a>=p:a<=p)return a;
  if(up?b>=p:b<=p)return p;
  return undefined;
 }
 function traverse(path){
  for(let j=0;j<path.length-1;j++){
   let a=path[j],b=path[j+1],guard=0;
   while(guard++<10000){
    const eligible=pending.filter(o=>o.entry||pos&&(!o.from||o.from===pos.id)&&o.direction!==pos.direction);
    const hits=eligible.map(o=>({o,p:crossing(o,a,b)})).filter(x=>x.p!==undefined)
       .sort((x,y)=>Math.abs(x.p-a)-Math.abs(y.p-a));
    if(!hits.length)break;
    const h=hits[0];pending=pending.filter(o=>o!==h.o);fill(h.o,h.p);a=h.p;
   }
  }
 }
 const engine={
  ntpConfigure(config){
   if(!config||bar.index!==-1)return;
   if(finite(config.capital)&&config.capital>0)capital=balance=config.capital;
   onClose=config.onClose===true;
   if(finite(config.defaultQty)&&config.defaultQty>0)defaultQty=config.defaultQty;
  },
  entry(id,direction,qty,limit,stop){
   id=String(id);direction=scalar(direction);
   if(direction!=="long"&&direction!=="short")return;
   if(pos?.direction===direction)return;
   const q=number(qty,defaultQty),l=optional(limit),s=optional(stop);
   if(q<=0)return;
   if(l!==undefined&&s!==undefined)throw Error("NTP stop-limit entry is not supported");
   stage({id,direction,qty:q,entry:true,type:l!==undefined?"limit":s!==undefined?"stop":"market",price:l??s});
  },
  order(id,direction,qty,limit,stop){this.entry(id,direction,qty,limit,stop)},
  close(id,qty){if(pos&&(id===undefined||id===pos.id))closeOrder(String(id??"CLOSE"),qty)},
  close_all(){if(pos)closeOrder("CLOSE ALL")},
  exit(id,fromEntry,profit,loss,limit,stop){
   if(!pos||fromEntry&&fromEntry!==pos.id)return;
   id=String(id);
   const d=pos.direction==="long"?"short":"long";
   const base={direction:d,from:pos.id,qty:pos.qty,entry:false};
   const l=optional(limit),s=optional(stop);
   if(l===undefined&&optional(profit)!==undefined||s===undefined&&optional(loss)!==undefined)
    throw Error("NTP relative ticks require symbol tick size; use absolute stop and limit");
   pending=pending.filter(o=>o.id!==id&&o.id!==id+"_stop");
   queued=queued.filter(o=>o.id!==id&&o.id!==id+"_stop");
   if(l!==undefined)stage({...base,id,type:"limit",price:l});
   if(s!==undefined)stage({...base,id:id+"_stop",type:"stop",price:s});
   if(l===undefined&&s===undefined)throw Error("NTP strategy.exit needs supported absolute level");
  },
  cancel(id){pending=pending.filter(o=>o.id!==id&&o.id!==id+"_stop");queued=queued.filter(o=>o.id!==id&&o.id!==id+"_stop")},
  cancelAll(){queued=[];pending=[]},
  cancel_all(){this.cancelAll()},
  get position_size(){return pos?pos.qty*(pos.direction==="long"?1:-1):0},
  get position_avg_price(){return pos?.price??NaN},
  get equity(){return balance+unrealized()},
  get closedtrades(){return trades.length},
  get opentrades(){return pos?1:0},
  get netprofit(){return balance-capital},
  get grossprofit(){return gp},
  get grossloss(){return -gl},
  ntp_entry_time(i){return (trades[Number(i)]?.entryTime??NaN)*1000},
  ntp_exit_time(i){return (trades[Number(i)]?.exitTime??NaN)*1000},
  ntp_entry_id(i){return trades[Number(i)]?.entryId??""},
  ntp_exit_id(i){return trades[Number(i)]?.exitId??""},
  ntp_profit(i){return trades[Number(i)]?.profit??NaN},
  ntp_entry_price(i){return trades[Number(i)]?.entryPrice??NaN},
  ntp_exit_price(i){return trades[Number(i)]?.exitPrice??NaN},
  ntp_size(i){const t=trades[Number(i)];return t?t.qty*(t.direction==="long"?1:-1):NaN},
  ntp_entry_bar_index(i){return trades[Number(i)]?.entryBar??NaN},
  ntp_exit_bar_index(i){return trades[Number(i)]?.exitBar??NaN},
  long:"long",short:"short",
  processBar(index,open,high,low,close,time){
   bar={index,open,high,low,close,time};
   pending.push(...queued);queued=[];
   // TradingView default OHLC path assumption; ties use low first.
   const path=Math.abs(open-high)<Math.abs(open-low)?[open,high,low,close]:[open,low,high,close];
   traverse(path);
  },
  ntpFinishBar(){
   if(onClose){
    pending.push(...queued);queued=[];
    // Only the closing tick is known after script evaluation; do not replay the bar's high/low.
    traverse([bar.close,bar.close]);
   }
   equityCurve.push({time:bar.time,equity:balance+unrealized()});
  },
  getResult(){
   let peak=capital,dd=0;
   for(const p of equityCurve){peak=Math.max(peak,p.equity);dd=Math.max(dd,peak-p.equity)}
   return {trades,equityCurve,netProfit:balance-capital,totalTrades:trades.length,
    winRate:trades.length?trades.filter(t=>t.profit>0).length/trades.length:0,
    profitFactor:gl?gp/gl:gp?Infinity:0,maxDrawdown:dd,signals:signals.slice()};
  }
 };
 return engine;
};
