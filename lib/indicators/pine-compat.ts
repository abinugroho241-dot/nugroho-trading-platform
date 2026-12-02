/** Convert an explicit RFC-like timestamp string into the same Unix millisecond literal.
 * No guessing local timezone and no rewriting arbitrary string contents.
 */
export function pineTimestampLiteral(raw:string):number|undefined{
 const m=/^timestamp\s*\(\s*(["'])(\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s+\d{2}:\d{2}(?::\d{2})?\s+[+-]\d{4})\1\s*\)$/.exec(raw.trim());
 if(!m)return undefined;
 const stamp=Date.parse(m[2]);return Number.isFinite(stamp)?stamp:undefined;
}
export function normalizePineTimestampLiterals(source:string):string{
 return source.replace(/\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\btimestamp\s*\(\s*(?:"[^"\n]*"|'[^'\n]*')\s*\)/g,
 token=>{
  if(!token.startsWith("timestamp"))return token;
  const value=pineTimestampLiteral(token);
  if(value===undefined)throw Error("PINE_TIMESTAMP_UNSUPPORTED: "+token.slice(0,100));
  return String(value);
 });
}

/** Preserve Pine's millisecond timestamps while the MIT runtime stores market bars in seconds.
 * The original source in the editor/library is never modified.
 */
export function normalizePineRuntimeTimeAndHistory(source:string,stepMs:number):string{
 let history=false;
 let key="ntpPositionHistory";
 while(new RegExp("\\b"+key+"\\b").test(source))key+="X";
 const normalized=source.replace(/\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\bstrategy\.position_size\s*\[\s*\d+\s*\]|(?<![\w.])time_close\b|(?<![\w.])time\b\s*\[\s*\d+\s*\]|(?<![\w.])time\b(?!\s*[\[(])/g,token=>{
  if(token.startsWith("//")||token.startsWith('"')||token.startsWith("'"))return token;
  if(token.startsWith("strategy.position_size")){history=true;return token.replace(/^strategy\.position_size/,key)}
  if(token==="time_close"){
   if(!Number.isFinite(stepMs)||stepMs<=0)throw Error("PINE_TIME_CLOSE_INTERVAL_UNKNOWN");
   return "(time * 1000 + "+stepMs+")";
  }
  return "("+token+" * 1000)";
 });
 if(!history)return normalized;
 const decl=/^\s*strategy\s*\(/m.exec(normalized);
 if(!decl)throw Error("PINE_POSITION_HISTORY_REQUIRES_STRATEGY");
 const open=decl.index+decl[0].lastIndexOf("(");
 let quote="",depth=0,escaped=false;
 for(let i=open;i<normalized.length;i++){
  const ch=normalized[i];
  if(escaped){escaped=false;continue}
  if(quote){if(ch==="\\")escaped=true;else if(ch===quote)quote="";continue}
  if(ch==="'"||ch==='"'){quote=ch;continue}
  if(ch==="(")depth++;
  if(ch===")"&&--depth===0){
   return normalized.slice(0,i+1)+"\n"+key+" = strategy.position_size\n"+normalized.slice(i+1);
  }
 }
 throw Error("PINE_STRATEGY_DECLARATION_INCOMPLETE");
}
