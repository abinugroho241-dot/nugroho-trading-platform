export type ChartTimezone="Asia/Jakarta"|"UTC"|"America/New_York";
export type InterfaceLanguage="id"|"en";
export const chartTimezones:readonly {id:ChartTimezone;label:string}[]=[
  {id:"Asia/Jakarta",label:"WIB (UTC+7)"},
  {id:"UTC",label:"UTC"},
  {id:"America/New_York",label:"New York"}
];
function utcDate(time:string|number|{year:number;month:number;day:number}):{date:Date;dateOnly:boolean}{
  if(typeof time==="number")return {date:new Date(time*1000),dateOnly:false};
  if(typeof time==="string"){
    if(/^\d{4}-\d{2}-\d{2}$/.test(time))return {date:new Date(time+"T12:00:00Z"),dateOnly:true};
    return {date:new Date(time),dateOnly:false};
  }
  return {date:new Date(Date.UTC(time.year,time.month-1,time.day,12)),dateOnly:true};
}
export function formatChartTimestamp(
  time:string|number|{year:number;month:number;day:number},
  timezone:ChartTimezone="Asia/Jakarta",
  language:InterfaceLanguage="id",
  kind:"date"|"time"|"full"="full"
):string {
  const {date,dateOnly}=utcDate(time);
  if(!Number.isFinite(date.getTime()))return "—";
  const locale=language==="id"?"id-ID":"en-US";
  if(dateOnly){
    // Daily/weekly data use a calendar date; do not shift its trading date to a different timezone.
    return new Intl.DateTimeFormat(locale,{timeZone:"UTC",day:"2-digit",month:"short",year:"numeric"}).format(date);
  }
  const opts:Intl.DateTimeFormatOptions={timeZone:timezone,hour12:false};
  if(kind==="date"||kind==="full"){opts.day="2-digit";opts.month="short";opts.year=kind==="full"?"numeric":undefined}
  if(kind==="time"||kind==="full"){opts.hour="2-digit";opts.minute="2-digit"}
  return new Intl.DateTimeFormat(locale,opts).format(date);
}
