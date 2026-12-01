import test from "node:test";
import assert from "node:assert/strict";
import {normalizePineDrawings,normalizePinePlotshapeLabels} from "../lib/indicators/pine-visuals.ts";

const times=Array.from({length:20},(_,i)=>1735689600+i*60);
test("actual Pine box/line/label draws at its original bar_index and price",()=>{
 const shapes=normalizePineDrawings({
  boxes:[{id:3,left:3,right:9,top:110,bottom:90,xloc:"bar_index",bgcolor:"#22c55e55",border_color:"#16a34a",text:"TP",_deleted:false}],
  labels:[{id:1,x:4,y:102,text:"CHoCH",style:"label_down",color:"#334155",textcolor:"#f8fafc"}],
  lines:[{id:9,x1:3,y1:101,x2:11,y2:101,color:"#38bdf8",width:2}],
  closedTrades:[{id:"Long",direction:"long",entryBar:3,exitBar:10,entryPrice:101,exitPrice:105,profit:4,qty:1}]
 },times);
 assert.equal(shapes.boxes[0].from,times[3]);
 assert.equal(shapes.boxes[0].to,times[9]);
 assert.equal(shapes.boxes[0].top,110);
 assert.equal(shapes.boxes[0].background,"#22c55e55");
 assert.equal(shapes.labels[0].text,"CHoCH");
 assert.equal(shapes.lines[0].endPrice,101);
 assert.equal(shapes.trades[0].profit,4);
});
test("Pine bar_time coordinates resolve without inventing timestamps",()=>{
 const shapes=normalizePineDrawings({labels:[
  {id:1,x:times[5]*1000,xloc:"bar_time",y:102,text:"BOS"},
  {id:2,x:times[5]*1000+55000,xloc:"bar_time",y:102,text:"NOT_A_BAR"}
 ]},times);
 assert.equal(shapes.labels.length,1);
 assert.equal(shapes.labels[0].at,times[5]);
});
test("deleted drawings and bad colors/coordinates are skipped or sanitized",()=>{
 const shapes=normalizePineDrawings({
  boxes:[{left:1,right:3,top:100,bottom:90,bgcolor:"url(javascript:bad)"},{left:1,right:4,top:105,bottom:88,_deleted:true}],
  labels:[{x:1000,y:100,text:"BOS"},{x:2,y:-8,text:"CHoCH"}],
  closedTrades:[{direction:"long",entryBar:1,exitBar:5,entryPrice:100,exitPrice:90,profit:-10,qty:1}]
 },times);
 assert.equal(shapes.boxes.length,1);
 assert.equal(shapes.boxes[0].background,"#2962ff26");
 assert.equal(shapes.labels.length,0);
 assert.equal(shapes.trades[0].profit,-10);
});
test("no script drawings or trades means no invented TP/SL rectangles",()=>{
 assert.deepEqual(normalizePineDrawings({},times),{boxes:[],lines:[],labels:[],trades:[]});
});

test("Pine future bar_index target boxes remain valid for forward projected TP SL",()=>{
 const last=times.length-1;
 const d=normalizePineDrawings({boxes:[{
   id:7,left:last-2,right:last+20,top:121,bottom:102,
   xloc:"bar_index",text:"Projected TP / SL",bgcolor:"#22c55e44"
 }]},times);
 assert.equal(d.boxes.length,1);
 assert.equal(d.boxes[0].fromIndex,last-2);
 assert.equal(d.boxes[0].toIndex,last+20);
 assert.equal(d.boxes[0].to,times[last]); // time proxy; renderer uses the exact future logical coordinate
});

test("Pine plotshape CHoCH and BOS are labels, not invented SELL entries",()=>{
 const bars=times.map((time,i)=>({time,high:105+i,low:95+i}));
 const source=[{
  title:"CHoCH",location:"abovebar",color:"#3b82f6",style:"label_down",
  values:[{time:times[5],value:1,text:"CHoCH"},{time:times[6],value:0,text:"CHoCH"}]
 },{
  title:"BOS",location:"belowbar",color:"#22c55e",
  values:[{time:times[10],value:1,text:"BOS"}]
 }];
 const labels=normalizePinePlotshapeLabels(source,bars);
 assert.equal(labels.length,2);
 assert.deepEqual(labels.map(x=>x.text),["CHoCH","BOS"]);
 assert.equal(labels[0].price,bars[5].high);
 assert.equal(labels[1].price,bars[10].low);
});
