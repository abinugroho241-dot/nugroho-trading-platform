import {pineTimestampLiteral} from "./pine-compat.ts";
export type PineParameterType="int"|"float"|"bool"|"string"|"color"|"time";
export type PineParameter={
  key:string;type:PineParameterType;title:string;group:string;
  defaultValue:number|boolean|string;
  min?:number;max?:number;step?:number;
  options?:string[];
  inline?:string;
};
export type PineProperty={
  key:string;label:string;value:string;
  type:"number"|"text"|"boolean";
};
type Span={text:string;start:number;end:number};
function quoted(value:string):string|null{
  const match=/^(["'])([\s\S]*)\1$/.exec(value.trim());
  return match?match[2]:null;
}
function splitArgs(raw:string):string[]{
  const arr:string[]=[];let start=0,depth=0,brackets=0,quote="",escape=false;
  for(let i=0;i<raw.length;i++){
    const ch=raw[i];
    if(escape){escape=false;continue}
    if(quote){if(ch==="\\"){escape=true;continue}if(ch===quote)quote="";continue}
    if(ch==="'"||ch==='"'){quote=ch;continue}
    if(ch==="(")depth++;
    else if(ch===")")depth--;
    else if(ch==="[")brackets++;
    else if(ch==="]")brackets--;
    else if(ch===","&&depth===0&&brackets===0){
      arr.push(raw.slice(start,i).trim());start=i+1;
    }
  }
  arr.push(raw.slice(start).trim());return arr;
}
function findCall(source:string,open:number):Span|null{
  let depth=0,quotedBy="",escape=false;
  for(let i=open;i<source.length;i++){
    const ch=source[i];
    if(escape){escape=false;continue}
    if(quotedBy){if(ch==="\\")escape=true;else if(ch===quotedBy)quotedBy="";continue}
    if(ch==="'"||ch==='"'){quotedBy=ch;continue}
    if(ch==="(")depth++;
    if(ch===")"){depth--;if(depth===0)return{text:source.slice(open+1,i),start:open,end:i+1}}
  }
  return null;
}
function namedAndPositional(raw:string){
  const args=splitArgs(raw),positional:string[]=[];
  const named=new Map<string,string>();
  for(const argument of args){
    const m=/^([a-zA-Z_]\w*)\s*=\s*([\s\S]+)$/.exec(argument);
    if(m)named.set(m[1],m[2].trim());else positional.push(argument.trim());
  }
  return {named,positional};
}
function numeric(value:string|undefined):number|undefined{
  if(!value)return undefined;
  const num=Number(value);
  return Number.isFinite(num)?num:undefined;
}
const pineColors:Record<string,string>={
  red:"#ef4444",green:"#22c55e",blue:"#3b82f6",aqua:"#22d3ee",
  orange:"#f97316",yellow:"#eab308",purple:"#a855f7",white:"#ffffff",
  black:"#000000",gray:"#94a3b8",silver:"#94a3b8",teal:"#14b8a6",
  lime:"#84cc16",fuchsia:"#d946ef",maroon:"#7f1d1d",navy:"#1e3a8a"
};
function color(value:string):string|undefined{
  const match=/^color\.([a-zA-Z]+)$/.exec(value);
  if(match)return pineColors[match[1]];
  const literal=quoted(value);
  if(literal&&/^#[\da-f]{6}$/i.test(literal))return literal;
  return undefined;
}
export function inspectPineInputs(source:string):PineParameter[]{
  if(source.length>200000)throw Error("INPUT_SOURCE_TOO_LARGE");
  const result:PineParameter[]=[];
  const groups=new Map<string,string>();
  for(const m of source.matchAll(/^\s*(?:string\s+)?([A-Za-z_]\w*)\s*=\s*("([^"\n]*)"|'([^'\n]*)')\s*(?:\/\/[^\n]*)?$/gm))groups.set(m[1],m[3]??m[4]);
  const matcher=/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*input\.(int|float|bool|string|color|time)\s*\(/g;
  let match:RegExpExecArray|null;
  while((match=matcher.exec(source))!==null){
    if(result.length>=120)break;
    const preceding=source.slice(source.lastIndexOf("\n",match.index)+1,match.index).trimStart();
    if(preceding.startsWith("//"))continue;
    const parsed=findCall(source,matcher.lastIndex-1);
    if(!parsed)continue;
    const [key,type]=[match[1],match[2] as PineParameterType];
    const {named,positional}=namedAndPositional(parsed.text);
    const raw=named.get("defval")??positional[0];
    const defaultValue:typeValue=type==="bool"
      ?(raw==="true"?true:raw==="false"?false:undefined)
      :type==="int"||type==="float"?numeric(raw)
      :type==="time"?pineTimestampLiteral(raw??"")??numeric(raw)
      :type==="color"?color(raw??"")
      :quoted(raw??"")??undefined;
    if(defaultValue===undefined)continue;
    const title=quoted(named.get("title")??positional[1]??"")??key;
    const rawGroup=named.get("group")??"";
    const group=quoted(rawGroup)??groups.get(rawGroup)??"General";
    const inline=quoted(named.get("inline")??"")??undefined;
    const min=numeric(named.get("minval")),max=numeric(named.get("maxval"));
    const step=numeric(named.get("step"));
    const optionsRaw=named.get("options");
    const options=optionsRaw&&optionsRaw.startsWith("[")&&optionsRaw.endsWith("]")
      ?splitArgs(optionsRaw.slice(1,-1)).map(v=>quoted(v)??v).slice(0,30)
      :undefined;
    result.push({key,type,title,group,defaultValue,min,max,step,inline,options});
  }
  return result;
}
type typeValue=number|boolean|string|undefined;
export function inspectPineProperties(source:string):PineProperty[]{
  const match=/\bstrategy\s*\(/.exec(source);
  if(!match)return [];
  const arg=findCall(source,match.index+match[0].lastIndexOf("("));
  if(!arg)return [];
  const {named}=namedAndPositional(arg.text);
  return ([
    ["initial_capital","Initial Capital","number"],
    ["pyramiding","Pyramiding","number"],
    ["default_qty_value","Order Size","number"],
    ["process_orders_on_close","Process on Close","boolean"],
    ["commission_value","Commission","number"],
    ["slippage","Slippage (ticks)","number"],
    ["margin_long","Margin Long","number"],
    ["margin_short","Margin Short","number"],
    ["currency","Currency","text"]
  ] as const).filter(([key])=>named.has(key)).map(([key,label,type])=>({
    key,label,type,value:named.get(key)!
  }));
}
export function updatePineProperty(source:string,key:string,value:string):string{
  const valid=["initial_capital","pyramiding","default_qty_value",
    "process_orders_on_close","commission_value","slippage",
    "margin_long","margin_short","currency"];
  if(!valid.includes(key))throw Error("UNSUPPORTED_PINE_PROPERTY");
  const strategy=/\bstrategy\s*\(/.exec(source);
  if(!strategy)throw Error("NO_STRATEGY_DECLARATION");
  const arg=findCall(source,strategy.index+strategy[0].lastIndexOf("("));
  if(!arg)throw Error("UNTERMINATED_STRATEGY_DECLARATION");
  const isBoolean=key==="process_orders_on_close";
  if(isBoolean&&!["true","false"].includes(value))throw Error("INVALID_PROPERTY_VALUE");
  if(!isBoolean&&key!=="currency"&&(!Number.isFinite(Number(value))||Number(value)<0))
    throw Error("INVALID_PROPERTY_VALUE");
  if(key==="currency"&&!/^currency\.[A-Z]{3}$/.test(value))throw Error("INVALID_PROPERTY_VALUE");
  const re=new RegExp("\\b"+key+"\\s*=\\s*([^,\\n)]+)");
  const next=re.test(arg.text)?arg.text.replace(re,key+"="+value):arg.text+", "+key+"="+value;
  return source.slice(0,arg.start+1)+next+source.slice(arg.end-1);
}

export function bindPineInputIds(source:string):string{
 const matcher=/\b([A-Za-z_]\w*)\s*=\s*input\.(int|float|bool|string|color|time)\s*\(/g;
 const inserts:{at:number;text:string}[]=[];
 let match:RegExpExecArray|null;
 while((match=matcher.exec(source))!==null){
  const prefix=source.slice(source.lastIndexOf("\n",match.index)+1,match.index).trimStart();
  if(prefix.startsWith("//"))continue;
  const call=findCall(source,matcher.lastIndex-1);
  if(!call)continue;
  const {named}=namedAndPositional(call.text);
  if(!named.has("id"))inserts.push({at:call.end-1,text:', id="'+match[1]+'"'});
  matcher.lastIndex=call.end;
 }
 let output=source;
 for(const insert of inserts.reverse())output=output.slice(0,insert.at)+insert.text+output.slice(insert.at);
 return output;
}

/**
 * The upstream compiler emits named arguments as a JS options object.
 * Its trading and drawing APIs instead take the required numeric values
 * positionally. Lower only documented compatible argument signatures;
 * leave the original saved Pine source unchanged.
 */
export function bindPineNamedRuntimeArgs(source:string):string{
 const matcher=/\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:box\.new|strategy\.entry|strategy\.exit)\s*\(/g;
 const replacements:{start:number;end:number;text:string}[]=[];
 let match:RegExpExecArray|null;
 while((match=matcher.exec(source))!==null){
  if(match[0].startsWith("//")||match[0].startsWith('"')||match[0].startsWith("'"))continue;
  const call=findCall(source,matcher.lastIndex-1);
  if(!call)throw Error("PINE_CALL_UNTERMINATED");
  const fn=match[0].slice(0,match[0].lastIndexOf("(")).trim();
  const {named,positional}=namedAndPositional(call.text);
  matcher.lastIndex=call.end;
  if(!named.size)continue;
  const names=fn==="box.new"?["left","top","right","bottom"]:fn==="strategy.entry"?["id","direction","qty","limit","stop"]:["id","from_entry","profit","loss","limit","stop"];
  const args=Array.from(positional);
  for(const [key,value] of named){
   const index=names.indexOf(key);
   if(index<0)continue;
   if(args[index]!==undefined)throw Error("PINE_DUPLICATE_ARGUMENT: "+fn+"."+key);
   args[index]=value;named.delete(key);
  }
  if(fn==="box.new"){
   if(names.some((_,i)=>args[i]===undefined))throw Error("PINE_BOX_COORDINATES_MISSING");
   if(args.length>4)throw Error("PINE_BOX_POSITIONAL_STYLE_UNSUPPORTED");
   args.push(...Array.from(named,([k,v])=>k+"="+v));
  }else{
   if(named.size)throw Error("PINE_ORDER_ARGUMENT_UNSUPPORTED: "+fn+" "+[...named.keys()].join(","));
   if(fn==="strategy.exit"&&args[4]!==undefined&&args[5]!==undefined){
    // Both absolute exit levels override relative profit/loss values.
    // Zero placeholders are ignored by the upstream API when absolute levels exist.
    args[2]??="0";args[3]??="0";
   }
   if(Array.from({length:args.length},(_,i)=>args[i]).some(x=>x===undefined))
    throw Error("PINE_ORDER_OPTIONAL_ARGUMENT_GAP: "+fn);
  }
  replacements.push({start:call.start+1,end:call.end-1,text:args.join(", ")});
 }
 let output=source;
 for(const r of replacements.reverse())output=output.slice(0,r.start)+r.text+output.slice(r.end);
 return output;
}

export function pineExecutionConfig(source:string){
 const fields=inspectPineProperties(source);
 const get=(key:string)=>fields.find(x=>x.key===key)?.value;
 return {capital:numeric(get("initial_capital"))??100000,onClose:get("process_orders_on_close")==="true",
  defaultQty:numeric(get("default_qty_value"))??1};
}
export function bindPineClosedTradeAccessors(source:string):string{
 return source.replace(/\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\bstrategy\.closedtrades\.(entry_time|exit_time|entry_id|exit_id|profit|entry_price|exit_price|size|entry_bar_index|exit_bar_index)\s*(?=\()/g,
  (token,field)=>field?"strategy.ntp_"+field:token);
}
