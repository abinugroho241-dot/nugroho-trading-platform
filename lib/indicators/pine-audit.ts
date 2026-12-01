/**
 * Non-executing Pine Script source audit.
 * This is a conservative compatibility report, not Pine compilation or
 * equivalence with TradingView's proprietary runtime/backtest engine.
 */
export const MAX_PINE_SOURCE_CHARS=200_000;
export type PineKind="indicator"|"strategy"|"library"|"unknown";
export type PineAuditIssue={
  line:number;
  feature:string;
  severity:"BLOCKED"|"INFO";
  detail:string;
};
export type PineAudit={
  kind:PineKind;
  title:string|null;
  version:string|null;
  characters:number;
  lines:number;
  executableInNtp:boolean;
  issues:PineAuditIssue[];
  summary:string;
};

const rules:{feature:string;expression:RegExp;detail:string}[]=[
  {feature:"strategy.*",expression:/\bstrategy\.(?:entry|exit|order|close|close_all|cancel|cancel_all|risk|opentrades|closedtrades|position_size|position_avg_price|equity|netprofit|grossprofit|grossloss)\b/,detail:"Pine strategy orders, fills, position state and performance are not implemented."},
  {feature:"request.*",expression:/\brequest\.[A-Za-z_]\w*\s*\(/,detail:"Cross-symbol or multi-timeframe lookups need a separately validated market-data adapter."},
  {feature:"input.*",expression:/\binput\.(?!int\s*\()[A-Za-z_]\w*\s*\(/,detail:"Only input.int() is currently executable in the NTP Pine subset."},
  {feature:"drawing API",expression:/\b(?:box|label|line|table|polyline)\.[A-Za-z_]\w*\s*\(/,detail:"Pine drawing objects are not interpreted by NTP; its separate TP/SL tool is not equivalent."},
  {feature:"Pine alert",expression:/\b(?:alert|alertcondition)\s*\(/,detail:"Pine alert evaluation has not been implemented."},
  {feature:"Pine loops",expression:/^(?:for|while)\s+/,detail:"Loops are outside the limited Pine subset."},
  {feature:"Pine conditionals",expression:/^(?:if|switch)\s*[\s(]/,detail:"Conditional Pine execution is outside the limited Pine subset."},
  {feature:"time/session",expression:/\b(?:hour|minute|dayofweek|session\.|time\s*\(|timestamp\s*\()/,detail:"Trading-session and timezone semantics require explicit conversion and backtesting."},
  {feature:"custom functions",expression:/=>/,detail:"Custom Pine functions are outside the limited Pine subset."},
  {feature:"advanced TA",expression:/\bta\.(?!sma\s*\(|ema\s*\(|rsi\s*\()[A-Za-z_]\w*\s*\(/,detail:"This technical-analysis function is not included in the supported subset."},
];

export function auditPineSource(source:string):PineAudit{
  if(typeof source!=="string")throw Error("Invalid Pine source");
  const characters=source.length;
  if(characters>MAX_PINE_SOURCE_CHARS)
    throw Error("Pine source exceeds "+MAX_PINE_SOURCE_CHARS.toLocaleString("en-US")+" characters");
  const raw=source.replace(/\r\n?/g,"\n").split("\n");
  const significant=raw.map((text,i)=>({line:i+1,text:text.trim()}))
    .filter(x=>x.text&&!x.text.startsWith("//"));
  const decl=significant.find(x=>/^(?:strategy|indicator|library)\s*\(/.test(x.text));
  const kind=(decl?.text.match(/^(strategy|indicator|library)\s*\(/)?.[1]??"unknown") as PineKind;
  const version=source.match(/^\s*\/\/\s*@version\s*=\s*(\d+)/m)?.[1]??null;
  const title=source.match(/(?:^|\n)\s*(?:strategy|indicator|library)\s*\(\s*"([^"\n]{1,200})"/)?.[1]??null;
  const issues:PineAuditIssue[]=[];
  function issue(line:number,feature:string,detail:string,severity:"BLOCKED"|"INFO"="BLOCKED"){
    if(issues.length<40&&!issues.some(x=>x.feature===feature&&x.line===line))
      issues.push({line,feature,severity,detail});
  }
  if(kind==="strategy")
    issue(decl?.line??1,"strategy()","This is a Pine strategy, not an indicator. NTP cannot execute Pine strategy.* orders or reproduce TradingView backtests. Source can be saved and audited.");
  else if(kind==="library")
    issue(decl?.line??1,"library()","Pine libraries are not executable by the NTP indicator subset.");
  else if(kind==="unknown")
    issue(1,"declaration","No indicator(), strategy() or library() declaration was found.");
  for(const row of significant){
    const code=row.text.split("//")[0];
    for(const rule of rules)if(rule.expression.test(code))
      issue(row.line,rule.feature,rule.detail);
  }
  if(significant.length>90&&kind==="indicator")
    issue(1,"complexity","The NTP indicator compiler supports at most 90 executable statements, regardless of editor size.");
  // The audit recognizes common incompatibilities; compilation is the final check
  // for indicator-subset eligibility. Never equate this flag with a passed compile.
  const executableInNtp=kind==="indicator"&&!issues.some(x=>x.severity==="BLOCKED");
  const summary=kind==="strategy"
    ?"Pine strategy recognized. File is retained, but NTP strategy execution and TradingView-equivalent backtesting are NOT available."
    :kind==="indicator"
      ?"Indicator recognized. Check compatibility findings and run the subset compiler before plotting."
      :"Source retained for review; no Pine execution is available for this declaration.";
  return {kind,title,version,characters,lines:raw.length,executableInNtp,issues,summary};
}
