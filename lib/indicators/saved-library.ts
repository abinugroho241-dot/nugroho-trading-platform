import type {IndicatorId} from "./engine";
export type InputValues=Record<string,number|string|boolean>;
export type PlotStyles=Record<string,{color?:string;width?:number;visible?:boolean}>;
export type SavedIndicator=
 {id:string;name:string;kind:"builtin";indicator:IndicatorId;period:number;color:string;created:string}|
 {id:string;name:string;kind:"pine";source:string;inputs:InputValues;styles:PlotStyles;created:string};
export const LIBRARY_KEY="ntp-indicator-library-v1";
export function readIndicatorLibrary():SavedIndicator[]{
 try{
 const raw=localStorage.getItem(LIBRARY_KEY);
 if(raw===null){
  const old=JSON.parse(localStorage.getItem("ntp-pine-versions-v1")||"[]");
  if(Array.isArray(old)){
   const migrated:SavedIndicator[]=old.filter(v=>v&&typeof v.source==="string"&&v.source.length<=200000&&typeof v.id==="string"&&typeof v.name==="string").slice(0,25).map(v=>({id:v.id,name:v.name,kind:"pine",source:v.source,inputs:{},styles:{},created:v.created??""}));
   localStorage.setItem(LIBRARY_KEY,JSON.stringify(migrated));return migrated;
  }
 }
 const stored=JSON.parse(raw||"[]");
 return Array.isArray(stored)?stored.filter(x=>x&&typeof x.id==="string"&&typeof x.name==="string"&&
  (x.kind==="builtin"||x.kind==="pine"&&typeof x.source==="string"&&x.source.length<=200000)).slice(0,40):[];
 }catch{return []}
}
export function upsertIndicator(items:SavedIndicator[],item:SavedIndicator):SavedIndicator[]{
 const existing=items.find(x=>x.kind===item.kind&&x.name===item.name);
 return [{...item,id:existing?.id??item.id},...items.filter(x=>x.id!==existing?.id&&x.id!==item.id)].slice(0,40);
}
