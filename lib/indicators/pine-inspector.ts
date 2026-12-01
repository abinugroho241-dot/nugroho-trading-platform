export type PineDeclaration = "strategy"|"indicator"|"library"|"unknown";
export type PineInspection = {
  kind:PineDeclaration;
  title:string|null;
  version:number|null;
  characters:number;
  lines:number;
  inputCount:number;
  plotCount:number;
  entryCount:number;
  exitCount:number;
  closeCount:number;
  orderCount:number;
  usesHourFilter:boolean;
  advancedFeatures:string[];
  mode:"INDICATOR_SUBSET_CANDIDATE"|"STRATEGY_INSPECTION_ONLY"|"LIBRARY_INSPECTION_ONLY"|"UNKNOWN";
  message:string;
};
export const MAX_PINE_SOURCE_CHARACTERS=262144;
export const MAX_PINE_SOURCE_LINES=6000;
function getDeclaration(code:string,kind:"strategy"|"indicator"|"library"):string|null{
  const m=new RegExp("(?:^|\\n)\\s*"+kind+"\\s*\\(","m").exec(code);
  if(!m)return null;
  const open=code.indexOf("(",m.index);
  if(open<0)return null;
  let depth=0,quote=false,escape=false;
  for(let i=open;i<code.length;i++){
    const ch=code[i];
    if(escape){escape=false;continue}
    if(ch==="\\"&&quote){escape=true;continue}
    if(ch==='"'){quote=!quote;continue}
    if(quote)continue;
    if(ch==="(")depth++;
    if(ch===")"){
      depth--;
      if(depth===0)return code.slice(open+1,i);
    }
  }
  return null;
}
export function inspectPineSource(source:string):PineInspection{
  if(typeof source!=="string"||source.length===0)throw Error("Kode Pine kosong.");
  if(source.length>MAX_PINE_SOURCE_CHARACTERS)throw Error("Pine melebihi batas aman 256 KiB.");
  const lines=source.split(/\r\n|\r|\n/).length;
  if(lines>MAX_PINE_SOURCE_LINES)throw Error("Pine melebihi 6.000 baris.");
  const strategies=getDeclaration(source,"strategy");
  const indicators=getDeclaration(source,"indicator");
  const libraries=getDeclaration(source,"library");
  const declaration=strategies??indicators??libraries;
  const kind:PineDeclaration=strategies!==null?"strategy":indicators!==null?"indicator":libraries!==null?"library":"unknown";
  const title=declaration?.match(/^\s*"((?:\\.|[^"\\])*)"/)?.[1]??null;
  const versionMatch=source.match(/\/\/@version\s*=\s*(\d+)/);
  const version=versionMatch?Number(versionMatch[1]):null;
  const masked=source.split(/\r\n|\r|\n/).map(line=>line.trimStart().startsWith("//")?"":line).join("\n");
  const plotCount=(masked.match(/\bplot(?:shape|char|arrow|bar|candle)?\s*\(/g)??[]).length;
  const entryCount=(masked.match(/\bstrategy\.entry\s*\(/g)??[]).length;
  const exitCount=(masked.match(/\bstrategy\.exit\s*\(/g)??[]).length;
  const closeCount=(masked.match(/\bstrategy\.close(?:_all)?\s*\(/g)??[]).length;
  const orderCount=(masked.match(/\bstrategy\.order\s*\(/g)??[]).length;
  const flags:[RegExp,string][]=[
    [/\brequest\.security(?:_lower_tf)?\s*\(/,"Multi-timeframe data (request.security)"],
    [/\b(?:line|label|box|table)\.(?:new|set_|delete|clear)/,"Chart drawings / labels / tables"],
    [/\bstrategy\.risk\./,"Strategy risk rules"],
    [/\bstrategy\.exit\s*\(/,"Strategy exit orders"],
    [/\bstrategy\.(?:entry|order|close)\s*\(/,"Strategy entry / order handling"],
    [/\b(?:array|matrix|map)\./,"Collection structures"],
    [/\b(?:for|while)\s+\w/,"Loops"],
    [/\b(?:alertcondition|alert)\s*\(/,"Alerts"]
  ];
  const advancedFeatures=flags.filter(([pattern])=>pattern.test(masked)).map(([,name])=>name);
  const usesHourFilter=/\b(?:hour|minute|session|timestamp|time)\b/.test(masked);
  const mode=PineInspectionMode(kind);
  const message=kind==="strategy"
    ?"Strategi Pine dikenali dan kode disimpan, tetapi NTP belum memiliki runtime strategi Pine lengkap. Tidak ada backtest strategi ini yang dijalankan."
    :kind==="indicator"
    ?"Indikator Pine dikenali. Hanya subset SMA, EMA, RSI, input.int dan plot yang dapat diterapkan langsung; sintaks lain akan dijelaskan sebagai belum didukung."
    :kind==="library"?"Library Pine dikenali; kompilasi library belum tersedia."
    :"Deklarasi indicator(), strategy(), atau library() tidak ditemukan.";
  return {kind,title,version,characters:source.length,lines,
    inputCount:(masked.match(/\binput(?:\.(?:int|float|bool|string|session|time|source|color|symbol|timeframe))?\s*\(/g)??[]).length,
    plotCount,entryCount,exitCount,closeCount,orderCount,
    usesHourFilter,advancedFeatures,mode,message};
}
function PineInspectionMode(kind:PineDeclaration):PineInspection["mode"]{
  if(kind==="strategy")return "STRATEGY_INSPECTION_ONLY";
  if(kind==="indicator")return "INDICATOR_SUBSET_CANDIDATE";
  if(kind==="library")return "LIBRARY_INSPECTION_ONLY";
  return "UNKNOWN";
}
