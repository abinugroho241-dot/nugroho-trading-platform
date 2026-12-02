/** Normalized, serializable Pine drawings. All positions come from the execution result. */
export type PineDrawingBox={
 id:number;from:number;to:number;fromIndex?:number;toIndex?:number;top:number;bottom:number;
 background:string;border:string;borderWidth:number;text:string;
};
export type PineDrawingLine={
 id:number;from:number;to:number;fromIndex?:number;toIndex?:number;startPrice:number;endPrice:number;
 color:string;width:number;style:string;
};
export type PineDrawingLabel={
 id:number;at:number;atIndex?:number;price:number;text:string;
 color:string;textColor:string;style:string;anchor?:"above"|"below";
};
export type PineCompletedTrade={
 id:string;direction:"long"|"short";entryTime:number;exitTime:number;
 entryPrice:number;exitPrice:number;profit:number;qty:number;
};
export type PineDrawings={
 boxes:PineDrawingBox[];lines:PineDrawingLine[];
 labels:PineDrawingLabel[];trades:PineCompletedTrade[];
};
type RawDrawing=Record<string,unknown>;
const cleanText=(v:unknown,max=36)=>String(v??"").replace(/[\x00-\x1f]/g," ").slice(0,max);
export function normalizeDrawingColor(value:unknown,fallback:string):string{
 if(typeof value!=="string")return fallback;
 const color=value.trim();
 if(/^#[0-9a-f]{3,4}(?:[0-9a-f]{3,4})?$/i.test(color))return color;
 if(/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(color))return color;
 const named:Record<string,string>={
  green:"#22c55e",red:"#ef4444",blue:"#3b82f6",white:"#ffffff",
  black:"#050a12",yellow:"#facc15",orange:"#fb923c",
  lime:"#84cc16",teal:"#14b8a6",aqua:"#22d3ee",purple:"#a855f7"
 };
 return named[color.replace(/^color\./,"").toLowerCase()]??fallback;
}
const num=(v:unknown):number|null=>{
 if(typeof v!=="number"||!Number.isFinite(v))return null;
 return v;
};
const positive=(v:number|null)=>v!==null&&v>0;
function resolveX(raw:unknown,xloc:unknown,barTimes:number[]):number|null{
 const x=num(raw);
 if(x===null||!barTimes.length)return null;
 if(typeof xloc==="string"&&xloc.includes("time")){
  const stamp=x>1e11?Math.floor(x/1000):x;
  return barTimes.includes(stamp)?stamp:null;
 }
 if(!Number.isInteger(x)||x<0||x>barTimes.length+500)return null;
 // Future bar_index is a legitimate Pine drawing coordinate. The chart uses
 // logicalToCoordinate(index); lastTime is only a backward-compatible proxy.
 return barTimes[Math.min(x,barTimes.length-1)];
}
const logical=(raw:unknown,xloc:unknown):number|undefined=>
 typeof xloc==="string"&&xloc.includes("time")?undefined:typeof raw==="number"&&
 Number.isInteger(raw)?raw:undefined;
const finiteValues=(...v:(number|null)[])=>v.every(x=>x!==null&&Number.isFinite(x));
const takeRaw=(value:unknown,limit:number):RawDrawing[]=>
 Array.isArray(value)?value.filter((x):x is RawDrawing=>x!==null&&typeof x==="object"&&!Array.isArray(x)).slice(-limit):[];
export function normalizePineDrawings(
 raw: {boxes?:unknown;lines?:unknown;labels?:unknown;closedTrades?:unknown},
 barTimes:number[]
):PineDrawings{
 const boxes:PineDrawingBox[]=[];
 for(const obj of takeRaw(raw.boxes,240)){
  if(obj._deleted===true)continue;
  const from=resolveX(obj.left,obj.xloc,barTimes),to=resolveX(obj.right,obj.xloc,barTimes);
  const top=num(obj.top),bottom=num(obj.bottom);
  if(!finiteValues(from,to,top,bottom)||!positive(top)||!positive(bottom))continue;
  if(from!>to!)continue;
  boxes.push({
   id:num(obj.id)??boxes.length,from:from!,to:to!,
   fromIndex:logical(obj.left,obj.xloc),toIndex:logical(obj.right,obj.xloc),
   top:Math.max(top!,bottom!),bottom:Math.min(top!,bottom!),
   background:normalizeDrawingColor(obj.bgcolor,"#2962ff26"),
   border:normalizeDrawingColor(obj.border_color,"#64748b"),
   borderWidth:Math.max(0,Math.min(3,num(obj.border_width)??1)),
   text:cleanText(obj.text,45)
  });
 }
 const lines:PineDrawingLine[]=[];
 for(const obj of takeRaw(raw.lines,350)){
  if(obj._deleted===true)continue;
  const from=resolveX(obj.x1,obj.xloc,barTimes),to=resolveX(obj.x2,obj.xloc,barTimes);
  const startPrice=num(obj.y1),endPrice=num(obj.y2);
  if(!finiteValues(from,to,startPrice,endPrice)||!positive(startPrice)||!positive(endPrice))continue;
  lines.push({id:num(obj.id)??lines.length,from:from!,to:to!,
   fromIndex:logical(obj.x1,obj.xloc),toIndex:logical(obj.x2,obj.xloc),
   startPrice:startPrice!,endPrice:endPrice!,
   color:normalizeDrawingColor(obj.color,"#38bdf8"),
   width:Math.max(1,Math.min(4,num(obj.width)??1)),
   style:cleanText(obj.style,20)});
 }
 const labels:PineDrawingLabel[]=[];
 for(const obj of takeRaw(raw.labels,450)){
  if(obj._deleted===true)continue;
  const at=resolveX(obj.x,obj.xloc,barTimes),price=num(obj.y);
  if(!finiteValues(at,price)||!positive(price))continue;
  const text=cleanText(obj.text,45).trim();
  if(!text)continue;
  labels.push({
   id:num(obj.id)??labels.length,at:at!,atIndex:logical(obj.x,obj.xloc),price:price!,text,
   color:normalizeDrawingColor(obj.color,"#334155"),
   textColor:normalizeDrawingColor(obj.textcolor,"#ffffff"),
   style:cleanText(obj.style,24)
  });
 }
 const trades:PineCompletedTrade[]=[];
 for(const obj of takeRaw(raw.closedTrades,120)){
  const entryTime=resolveX(obj.entryBar,"bar_index",barTimes)
      ??resolveX(obj.entryTime,"bar_time",barTimes);
  const exitTime=resolveX(obj.exitBar,"bar_index",barTimes)
      ??resolveX(obj.exitTime,"bar_time",barTimes);
  const entryPrice=num(obj.entryPrice),exitPrice=num(obj.exitPrice);
  const profit=num(obj.profit),qty=num(obj.qty);
  if(!finiteValues(entryTime,exitTime,entryPrice,exitPrice,profit,qty)||
    !positive(entryPrice)||!positive(exitPrice)||!positive(qty)||entryTime!>exitTime!)continue;
  const direction=obj.direction==="short"?"short":obj.direction==="long"?"long":null;
  if(!direction)continue;
  trades.push({id:cleanText(obj.id,50),direction,
   entryTime:entryTime!,exitTime:exitTime!,entryPrice:entryPrice!,
   exitPrice:exitPrice!,profit:profit!,qty:qty!});
 }
 return {boxes,lines,labels,trades};
}

/** Plotshape annotations are visual events, not broker BUY/SELL orders. */
export function normalizePinePlotshapeLabels(
 rawShapes:unknown,
 bars:{time:number;high:number;low:number}[]
):PineDrawingLabel[]{
 if(!Array.isArray(rawShapes)||bars.length===0)return [];
 const byTime=new Map(bars.map((b,i)=>[b.time,{...b,index:i}]));
 const output:PineDrawingLabel[]=[];
 for(const shape of rawShapes.slice(0,100)){
  if(!shape||typeof shape!=="object")continue;
  const s=shape as Record<string,unknown>;
  if(!Array.isArray(s.values))continue;
  const location=String(s.location??"");
  const above=location.toLowerCase().includes("above");
  const below=location.toLowerCase().includes("below");
  for(const value of s.values.slice(-1500)){
   if(!value||typeof value!=="object")continue;
   const v=value as Record<string,unknown>;
   const n=num(v.value),time=num(v.time);
   if(n===null||n===0||time===null)continue;
   const bar=byTime.get(time>1e11?Math.floor(time/1000):time);
   if(!bar)continue;
   const text=cleanText(v.text??s.title,28).trim();
   if(!text)continue;
   const price=above?bar.high:below?bar.low:n>0?n:null;
   if(!positive(price))continue;
   if(output.some(x=>x.at===bar.time&&x.text===text))continue;
   output.push({id:output.length+10000,at:bar.time,atIndex:bar.index,price:price!,
     text,color:normalizeDrawingColor(s.color,"#334155"),textColor:"#ffffff",
     style:cleanText(s.style,22),anchor:above?"above":below?"below":undefined});
   if(output.length>=240)return output;
  }
 }
 return output;
}
