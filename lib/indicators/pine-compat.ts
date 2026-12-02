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
