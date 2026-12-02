import type {Candle} from "../market/types";
import {sma, ema, indicator, type Values} from "./engine.ts";
import {MAX_PINE_SOURCE_CHARS} from "./pine-audit.ts";

export type PineInput = {key:string; label:string; value:number; min:number; max:number};
export type PinePlot = {source:string; title:string; color:string; width:number};
export type PineCalculation = {key:string; operation:"sma"|"ema"|"rsi"; source:string; period:string};
export type PineProgram = {name:string; overlay:boolean; inputs:PineInput[]; calculations:PineCalculation[]; plots:PinePlot[]};
export type PineLine = {name:string;values:Values;color:string;width:number};

const names:Record<string,string>={
  aqua:"#22d3ee",blue:"#3b82f6",red:"#ef4444",green:"#22c55e",
  orange:"#fb923c",yellow:"#facc15",purple:"#a78bfa",
  fuchsia:"#e879f9",white:"#e2e8f0",black:"#0f172a",
  gray:"#94a3b8",grey:"#94a3b8",lime:"#84cc16",teal:"#14b8a6",
  silver:"#94a3b8",maroon:"#991b1b",navy:"#1e3a8a"
};

function argsOf(raw:string):string[]{
  const out:string[]=[];let part="",depth=0,quoted=false;
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(c==='"' && raw[i-1]!=="\\")quoted=!quoted;
    if(!quoted){
      if(c==="(")depth++;
      if(c===")")depth--;
      if(depth<0)throw Error("Pine syntax: unmatched parentheses");
      if(c===","&&depth===0){out.push(part.trim());part="";continue;}
    }
    part+=c;
  }
  if(quoted||depth!==0)throw Error("Pine syntax: unmatched quote or parentheses");
  out.push(part.trim());return out;
}
const quoted=(x:string)=>/^"[^"]{1,80}"$/.test(x)?x.slice(1,-1):null;
const fieldNames=["open","high","low","close","hl2","hlc3","ohlc4"];
const identifier=/^[A-Za-z_][A-Za-z0-9_]*$/;

export function compilePineSubset(code:string):PineProgram{
  if(typeof code!=="string"||code.length>MAX_PINE_SOURCE_CHARS)
    throw Error("Pine source exceeds "+MAX_PINE_SOURCE_CHARS.toLocaleString("en-US")+" characters");
  if(/^\s*strategy\s*\(/m.test(code))
    throw Error("STRATEGY_NOT_EXECUTABLE: strategy() requires an execution/backtest engine that NTP Pine subset does not provide. Code remains available for audit or export.");
  if(/^\s*library\s*\(/m.test(code))
    throw Error("LIBRARY_NOT_EXECUTABLE: Pine libraries cannot run in the NTP indicator subset.");
  const lines=code.replace(/\r/g,"").split("\n").map(s=>s.trim())
    .filter(s=>s && !s.startsWith("//"));
  if(lines.length>90)throw Error("Pine subset supports at most 90 statements");
  let name="",overlay=true,declared=false;
  const inputs:PineInput[]=[],calculations:PineCalculation[]=[],plots:PinePlot[]=[];
  const keys=new Set<string>();
  for(const text of lines){
    const dec=/^indicator\((.*)\)$/.exec(text);
    if(dec){
      if(declared)throw Error("Only one indicator() declaration is supported");
      const args=argsOf(dec[1]);const title=quoted(args[0]||"");
      if(!title)throw Error("indicator() requires a quoted title");
      name=title;declared=true;
      for(const arg of args.slice(1)){
        const ov=/^overlay\s*=\s*(true|false)$/.exec(arg);
        const sh=/^shorttitle\s*=\s*"[^"]{1,80}"$/.exec(arg);
        if(sh)continue;
        if(!ov)throw Error("Unsupported indicator() argument: "+arg);
        overlay=ov[1]==="true";
      }continue;
    }
    const input=/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*input\.int\((.*)\)$/.exec(text);
    if(input){
      const key=input[1],parts=argsOf(input[2]);
      if(keys.has(key)||fieldNames.includes(key))throw Error("Duplicate Pine identifier: "+key);
      const value=Number(parts[0]);
      if(!Number.isInteger(value))throw Error("input.int requires an integer default");
      let label=key,min=2,max=200;
      for(const part of parts.slice(1)){
        const q=quoted(part);
        if(q){label=q;continue}
        const m=/^(minval|maxval|title)\s*=\s*(.+)$/.exec(part);
        if(!m)throw Error("Unsupported Pine input parameter: "+part);
        if(m[1]==="title"){const title=quoted(m[2]);if(!title)throw Error("Invalid input title");label=title;}
        else{const v=Number(m[2]);if(!Number.isInteger(v))throw Error("Input bounds must be integers");if(m[1]==="minval")min=v;else max=v;}
      }
      if(min<2||max>200||min>max||value<min||value>max)throw Error("Pine periods must be in range 2–200");
      inputs.push({key,label,value,min,max});keys.add(key);continue;
    }
    const calc=/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*ta\.(sma|ema|rsi)\((.*)\)$/.exec(text);
    if(calc){
      const [,key,operation,argsText]=calc;
      if(keys.has(key)||fieldNames.includes(key))throw Error("Duplicate Pine identifier: "+key);
      const [source,period,...extra]=argsOf(argsText);
      if(!source||!fieldNames.includes(source)||!period||extra.length)
        throw Error("Only ta.sma/ema/rsi(price_source, period) is supported");
      if(operation==="rsi"&&source!=="close")throw Error("RSI source must be close in this subset");
      if(!identifier.test(period)&&!/^\d+$/.test(period))throw Error("Unsupported period expression");
      if(identifier.test(period)&&!inputs.some(v=>v.key===period))throw Error("Undeclared Pine input: "+period);
      if(/^\d+$/.test(period)&&(Number(period)<2||Number(period)>200))throw Error("Period must be 2–200");
      calculations.push({key,operation:operation as PineCalculation["operation"],source,period});
      keys.add(key);continue;
    }
    const plot=/^plot\((.*)\)$/.exec(text);
    if(plot){
      if(plots.length>=8)throw Error("Maximum eight Pine plots");
      let [source,...parts]=argsOf(plot[1]);
      if(!source)throw Error("plot() requires a series");
      const inline=/^ta\.(sma|ema|rsi)\((.*)\)$/.exec(source);
      if(inline){
        const sourceArgs=argsOf(inline[2]);
        const [field,period,...extra]=sourceArgs;
        if(!field||!fieldNames.includes(field)||!period||extra.length||
          (inline[1]==="rsi"&&field!=="close")||
          (!/^\d+$/.test(period)&&!inputs.some(i=>i.key===period)))
          throw Error("Unsupported inline Pine plot expression");
        if(/^\d+$/.test(period)&&(Number(period)<2||Number(period)>200))
          throw Error("Period must be 2–200");
        const key="_inline_plot_"+plots.length;
        calculations.push({key,operation:inline[1] as PineCalculation["operation"],source:field,period});
        source=key;
      }
      if(!calculations.some(x=>x.key===source)&&!fieldNames.includes(source))
        throw Error("plot() expects a declared series or price source");
      let title=source,color="#38bdf8",width=2;
      for(const part of parts){
        const q=quoted(part);if(q){title=q;continue}
        const m=/^(title|color|linewidth)\s*=\s*(.+)$/.exec(part);
        if(!m)throw Error("Unsupported plot() parameter: "+part);
        if(m[1]==="title"){const t=quoted(m[2]);if(!t)throw Error("Invalid plot title");title=t;}
        if(m[1]==="linewidth"){width=Number(m[2]);if(!Number.isInteger(width)||width<1||width>4)throw Error("linewidth must be 1–4");}
        if(m[1]==="color"){
          const v=m[2].replace(/^color\./,"");
          color=names[v]??(quoted(v)&&/^#[0-9a-fA-F]{6}$/.test(quoted(v)!)?quoted(v)!:"");
          if(!color)throw Error("Unsupported Pine plot color");
        }
      }
      plots.push({source,title,color,width});continue;
    }
    throw Error("Unsupported Pine statement: "+text.slice(0,110));
  }
  if(!declared)throw Error("Missing indicator() declaration");
  if(!plots.length)throw Error("At least one plot() is required");
  return {name,overlay,inputs,calculations,plots};
}

export function runPineSubset(program:PineProgram,candles:Candle[],overrides:Record<string,number>={}):PineLine[]{
  if(candles.length>5000)throw Error("Pine preview limited to 5000 candles");
  const inputs=new Map(program.inputs.map(x=>{
    const value=overrides[x.key]??x.value;
    if(!Number.isInteger(value)||value<x.min||value>x.max)throw Error("Invalid Pine input: "+x.key);
    return [x.key,value];
  }));
  const source=(key:string):Values=>candles.map(c=>key==="hl2"?(c.high+c.low)/2:
    key==="hlc3"?(c.high+c.low+c.close)/3:
    key==="ohlc4"?(c.open+c.high+c.low+c.close)/4:
    c[key as "open"|"high"|"low"|"close"]);
  const computed=new Map<string,Values>();
  for(const calc of program.calculations){
    const period=/^\d+$/.test(calc.period)?Number(calc.period):inputs.get(calc.period);
    if(period===undefined)throw Error("Missing Pine period input");
    const value=calc.operation==="rsi"
      ?indicator("RSI",candles,period).lines.RSI
      :calc.operation==="sma"?sma(source(calc.source),period):ema(source(calc.source),period);
    computed.set(calc.key,value);
  }
  return program.plots.map(plot=>{
    const values=computed.get(plot.source)??(fieldNames.includes(plot.source)?source(plot.source):undefined);
    if(!values)throw Error("Missing Pine plot series: "+plot.source);
    return {name:plot.title,values,color:plot.color,width:plot.width};
  });
}

export const DEFAULT_PINE=`//@version=6
indicator("NTP Dual Moving Average", overlay=true)
fastLength = input.int(9, "Fast", minval=2, maxval=200)
slowLength = input.int(21, "Slow", minval=2, maxval=200)
fastMA = ta.ema(close, fastLength)
slowMA = ta.sma(close, slowLength)
plot(fastMA, title="EMA Fast", color=color.aqua, linewidth=2)
plot(slowMA, title="SMA Slow", color=color.orange, linewidth=2)`;
