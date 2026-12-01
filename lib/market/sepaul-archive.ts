import { unzipSync, strFromU8 } from "fflate";
import type { Candle, HistoricalSeries } from "./types";

/**
 * CC BY 4.0: Sepaul Research, "Empirical Market Datasets".
 * Source: https://github.com/sepaulresearch/market-datasets
 * Data are indicative OTC/CFD broker bids, NOT consolidated exchange trades.
 */
export const ARCHIVE_URL =
  "https://raw.githubusercontent.com/sepaulresearch/market-datasets/main/data/xauusd/xauusd_raw_spread_multitf.zip";
export const SOURCE_PAGE = "https://github.com/sepaulresearch/market-datasets";
export const SOURCE_LICENSE = "CC BY 4.0";
const MAX_ARCHIVE_BYTES = 65 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 350 * 1024 * 1024;

export type ArchiveDataset = {
  series: HistoricalSeries;
  year: number;
  source: string;
  license: string;
  duplicatesRemoved: number;
};

export function parseGoldM1Archive(
  bytes: Uint8Array,
  year: number,
  notify?: (message: string) => void
): ArchiveDataset {
  if (!Number.isInteger(year) || year < 2021 || year > 2025)
    throw Error("UNSUPPORTED_ARCHIVE_YEAR");
  if (bytes.byteLength < 100 || bytes.byteLength > MAX_ARCHIVE_BYTES)
    throw Error("INVALID_ARCHIVE_SIZE");
  let candidateSize = 0;
  const unzipped = unzipSync(bytes, {
    filter: info => {
      const match = /(?:^|\/)xauusd_m1\.csv$/i.test(info.name);
      if (match) {
        if (!Number.isFinite(info.originalSize) ||
            info.originalSize > MAX_EXTRACTED_BYTES ||
            info.originalSize < 1000) throw Error("ARCHIVE_ENTRY_SIZE_INVALID");
        candidateSize = info.originalSize;
      }
      return match;
    }
  });
  const name = Object.keys(unzipped).find(n => /(?:^|\/)xauusd_m1\.csv$/i.test(n));
  if (!name || !candidateSize) throw Error("M1_ARCHIVE_ENTRY_NOT_FOUND");
  notify?.("Membaca arsip XAU/USD M1…");
  const source = strFromU8(unzipped[name]);
  const firstLineEnd = source.indexOf("\n");
  if (firstLineEnd < 0) throw Error("CSV_HEADER_MISSING");
  const header = source.slice(0,firstLineEnd).replace(/\r/g,"").split(",")
    .map(h=>h.trim().replaceAll('"',"").toLowerCase());
  const index=(name:string)=>header.indexOf(name);
  const timeIndex=index("time"),openIndex=index("open"),highIndex=index("high"),
    lowIndex=index("low"),closeIndex=index("close"),tickIndex=index("tick_volume");
  if ([timeIndex,openIndex,highIndex,lowIndex,closeIndex].some(v=>v<0))
    throw Error("UNRECOGNIZED_ARCHIVE_COLUMNS");
  const candles:Candle[]=[],prefix=String(year);
  const seen=new Set<string>();
  let duplicatesRemoved=0,scanned=0;
  for(let start=firstLineEnd+1;start<source.length;){
    const next=source.indexOf("\n",start);
    const end=next<0?source.length:next;
    const rowText=source.slice(start,end).trim();
    start=next<0?source.length:end+1;
    if (!rowText) continue;
    scanned++;
    if (!rowText.startsWith(prefix+"-")) continue;
    const columns=rowText.split(",");
    const rawTime=columns[timeIndex]?.trim().replaceAll('"',"");
    if(!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(rawTime??""))
      throw Error("BAD_ARCHIVE_TIMESTAMP");
    const ms=Date.parse(rawTime.replace(" ","T")+"Z");
    if(!Number.isFinite(ms) || new Date(ms).getUTCFullYear()!==year ||
       ms%60000!==0) throw Error("BAD_ARCHIVE_TIMESTAMP");
    const date=new Date(ms).toISOString();
    const open=Number(columns[openIndex]),high=Number(columns[highIndex]),
      low=Number(columns[lowIndex]),close=Number(columns[closeIndex]);
    if (![open,high,low,close].every(v=>Number.isFinite(v)&&v>0) ||
        high<Math.max(open,close) || low>Math.min(open,close))
      throw Error("BAD_ARCHIVE_OHLC");
    const volText=tickIndex>=0?columns[tickIndex]?.trim():"";
    const vol=volText?Number(volText):null;
    if(vol!==null&&(!Number.isFinite(vol)||vol<0))throw Error("BAD_ARCHIVE_TICK_VOLUME");
    if(seen.has(date)){duplicatesRemoved++;continue}
    seen.add(date);
    candles.push({date,open,high,low,close,volume:vol});
    if(candles.length>600000)throw Error("M1_CANDLE_LIMIT_EXCEEDED");
    if(scanned%300000===0)notify?.("Memvalidasi "+candles.length.toLocaleString("id-ID")+" candle "+year+"…");
  }
  candles.sort((a,b)=>a.date.localeCompare(b.date));
  if(!candles.length)throw Error("ARCHIVE_YEAR_EMPTY");
  return {
    series:{
      provider:"sepaulresearch-ccby4",asset:"commodity",symbol:"XAU/USD",
      interval:"1min",dataType:"HISTORICAL_INTRADAY",
      timezone:"UTC",candles,indicative:true,imported:true
    },
    year,source:SOURCE_PAGE,license:SOURCE_LICENSE,duplicatesRemoved
  };
}
