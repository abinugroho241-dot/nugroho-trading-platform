import type { Interval } from "./types";
export const intervals:Interval[]=["1min","5min","15min","30min","45min","1h","2h","4h","8h","1d","1w","1mo"];
export const exchanges=[["","Provider default"],["XIDX","Indonesia (IDX)"],["XNAS","NASDAQ"],["XNYS","NYSE"],["XTKS","Tokyo"],["XHKG","Hong Kong"],["XSHG","Shanghai"],["XSHE","Shenzhen"],["XSES","Singapore"],["XKLS","Malaysia"],["XLON","London"],["XETR","Xetra"],["XFRA","Frankfurt"],["XASX","Australia"],["XNSE","India NSE"],["XBOM","India BSE"],["XKRX","Korea"],["XTSE","Toronto"]] as const;
export const fxWatch=["EUR/USD","GBP/USD","USD/JPY","AUD/USD","USD/CAD","USD/CHF","NZD/USD","EUR/JPY","GBP/JPY","USD/IDR"];
export const stockWatch=["BBCA","BBRI","BMRI","TLKM","PGAS"];
