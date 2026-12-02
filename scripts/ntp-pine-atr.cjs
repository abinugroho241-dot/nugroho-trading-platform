"use strict";
/** Pine ATR = Wilder RMA of true range, seeded by the first N valid values.
 * Use the actual bar series; no early signal before the seed is ready.
 */
exports.installAtr=function(ta,getIndex){
 const state=new Map();
 ta.atr=function(length,high,low,close,id="default_atr"){
  const n=Number(length),i=getIndex();
  if(!Number.isInteger(n)||n<1||!high||!low||!close)return NaN;
  const k=id+":"+n;
  const tr=offset=>{
   const h=high.get(offset),l=low.get(offset),p=close.get(offset+1);
   if(!Number.isFinite(h)||!Number.isFinite(l))return NaN;
   return Number.isFinite(p)?Math.max(h-l,Math.abs(h-p),Math.abs(l-p)):h-l;
  };
  let s=state.get(k);
  if(s?.index===i)return s.value;
  if(!s||s.index!==i-1){
   s={index:-1,count:0,sum:0,value:NaN};
   for(let offset=i;offset>=1;offset--){
    const x=tr(offset);if(!Number.isFinite(x))continue;
    if(s.count<n){s.sum+=x;if(++s.count===n)s.value=s.sum/n}
    else s.value=(s.value*(n-1)+x)/n;
   }
  }
  const x=tr(0);
  if(Number.isFinite(x)){
   if(s.count<n){s.sum+=x;if(++s.count===n)s.value=s.sum/n}
   else s.value=(s.value*(n-1)+x)/n;
  }
  s.index=i;state.set(k,s);return s.value;
 };
 return ta;
};
