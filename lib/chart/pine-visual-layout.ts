import type {PineDrawings} from "../indicators/pine-visuals";
export type PineBoxPixel={id:number;left:number;top:number;width:number;height:number;background:string;border:string;borderWidth:number;text:string};
export type PineLinePixel={id:number;left:number;top:number;width:number;angle:number;color:string;stroke:number;style:string};
export type PineLabelPixel={id:number;left:number;top:number;text:string;background:string;color:string;style:string;anchor?:"above"|"below"};
export type PineTradePixel={id:string;left:number;top:number;width:number;height:number;positive:boolean;profit:number;direction:"long"|"short"};
export type PinePixelLayout={boxes:PineBoxPixel[];lines:PineLinePixel[];labels:PineLabelPixel[];trades:PineTradePixel[]};
const minimum=0.001;
const ok=(n:number|null):n is number=>n!==null&&Number.isFinite(n);
export function layoutPineDrawings(
 drawings:PineDrawings,
 atTime:(time:number)=>number|null,
 atPrice:(price:number)=>number|null,
 atLogical?:(barIndex:number)=>number|null
):PinePixelLayout{
 const xCoord=(time:number,logicalIndex?:number)=>
  logicalIndex!==undefined&&atLogical?atLogical(logicalIndex):atTime(time);
 const boxes:PineBoxPixel[]=[];
 for(const d of drawings.boxes.slice(-160)){
  const x1=xCoord(d.from,d.fromIndex),x2=xCoord(d.to,d.toIndex),y1=atPrice(d.top),y2=atPrice(d.bottom);
  if(!ok(x1)||!ok(x2)||!ok(y1)||!ok(y2))continue;
  boxes.push({id:d.id,left:Math.min(x1,x2),top:Math.min(y1,y2),
    width:Math.max(3,Math.abs(x2-x1)),height:Math.max(3,Math.abs(y2-y1)),
    background:d.background,border:d.border,borderWidth:d.borderWidth,text:d.text});
 }
 const lines:PineLinePixel[]=[];
 for(const d of drawings.lines.slice(-160)){
  const x1=xCoord(d.from,d.fromIndex),x2=xCoord(d.to,d.toIndex),y1=atPrice(d.startPrice),y2=atPrice(d.endPrice);
  if(!ok(x1)||!ok(x2)||!ok(y1)||!ok(y2))continue;
  const dx=x2-x1,dy=y2-y1;
  lines.push({id:d.id,left:x1,top:y1,width:Math.max(minimum,Math.hypot(dx,dy)),
    angle:Math.atan2(dy,dx)*180/Math.PI,color:d.color,stroke:d.width,style:d.style});
 }
 const labels:PineLabelPixel[]=[];
 for(const d of drawings.labels.slice(-220)){
  const x=xCoord(d.at,d.atIndex),y=atPrice(d.price);
  if(!ok(x)||!ok(y))continue;
  labels.push({id:d.id,left:x,top:y,text:d.text,background:d.color,color:d.textColor,style:d.style,anchor:d.anchor});
 }
 const trades:PineTradePixel[]=[];
 for(const d of drawings.trades.slice(-75)){
  const x1=atTime(d.entryTime),x2=atTime(d.exitTime);
  const y1=atPrice(d.entryPrice),y2=atPrice(d.exitPrice);
  if(!ok(x1)||!ok(x2)||!ok(y1)||!ok(y2))continue;
  trades.push({
    id:d.id+"_"+d.entryTime,left:Math.min(x1,x2),top:Math.min(y1,y2),
    width:Math.max(3,Math.abs(x2-x1)),height:Math.max(3,Math.abs(y2-y1)),
    positive:d.profit>0,profit:d.profit,direction:d.direction
  });
 }
 return {boxes,lines,labels,trades};
}
