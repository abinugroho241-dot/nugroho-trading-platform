import test from "node:test";
import assert from "node:assert/strict";
import {layoutPineDrawings} from "../lib/chart/pine-visual-layout.ts";
const x=t=>t*10, y=p=>500-p*2;
test("Pine chart boxes stay anchored to source times and prices after zoom",()=>{
 const drawings={boxes:[{id:1,from:3,to:8,top:120,bottom:100,
   background:"#22c55e55",border:"#22c55e",borderWidth:1,text:"TP"}],
   lines:[],labels:[],trades:[]};
 const a=layoutPineDrawings(drawings,x,y).boxes[0];
 const b=layoutPineDrawings(drawings,t=>t*20,y).boxes[0];
 assert.equal(a.left,30);
 assert.equal(a.top,260);
 assert.equal(a.width,50);
 assert.equal(a.height,40);
 assert.equal(b.width,100);
 assert.equal(a.text,"TP");
});
test("script CHoCH labels and actual trade record are plotted at their own data coordinates",()=>{
 const drawings={
  boxes:[],lines:[{id:3,from:2,to:5,startPrice:110,endPrice:115,color:"#fff",width:2,style:"solid"}],
  labels:[{id:1,at:4,price:112,text:"CHoCH",color:"#345",textColor:"#fff",style:"label_down"}],
  trades:[{id:"Long",direction:"long",entryTime:3,exitTime:8,entryPrice:105,exitPrice:118,profit:13,qty:1}]
 };
 const layout=layoutPineDrawings(drawings,x,y);
 assert.equal(layout.labels[0].text,"CHoCH");
 assert.equal(layout.labels[0].left,40);
 assert.equal(layout.trades[0].profit,13);
 assert.equal(layout.trades[0].positive,true);
 assert.equal(layout.trades[0].width,50);
 assert.ok(layout.lines[0].width>30);
});
test("no drawings in Pine result must not fabricate TP SL areas",()=>{
 assert.deepEqual(layoutPineDrawings({boxes:[],lines:[],labels:[],trades:[]},x,y),
 {boxes:[],lines:[],labels:[],trades:[]});
});

test("forward projected Pine script box uses future logical x, never duplicate last time",()=>{
 const drawings={boxes:[{
  id:9,from:1000,to:1200,fromIndex:7,toIndex:31,
  top:120,bottom:100,background:"#22c55e55",border:"#16a34a",borderWidth:1,text:"TP"
 }],lines:[],labels:[],trades:[]};
 const shape=layoutPineDrawings(drawings,t=>t/10,p=>500-p*2,i=>i*12).boxes[0];
 assert.equal(shape.left,84);
 assert.equal(shape.width,288);
 assert.equal(shape.top,260);
});
