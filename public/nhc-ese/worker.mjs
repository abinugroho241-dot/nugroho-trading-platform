import {MODEL,createEngine} from "./engine.mjs";
function csvFields(line){let a=[],s="",quote=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quote&&line[i+1]==='"'){s+='"';i++}else quote=!quote}else if(c===","&&!quote){a.push(s.trim());s=""}else s+=c}a.push(s.trim());if(quote)throw Error("Quoted newline/invalid CSV not supported");return a}
function minute(v){let s=v.trim();let m;if(/^\d+$/.test(s)){const x=Number(s);m=x>1e12?x/60000:x>1e9?x/60:x}else{const iso=s.replace(" ","T");m=Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(iso)?iso:iso+"Z")/60000}if(!Number.isSafeInteger(m))throw Error("Timestamp must be an exact UTC minute: "+s);return m}

// Visual scan uses the same CSV decoding, but never changes engine.mjs.
async function readFiles(files,visit,progress){
 let count=0;
 for(const file of files){
  let carry="",header=null,ix=null,local=0,stop=false;
  const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
  const parse=line=>{
   line=line.replace(/^\uFEFF/,"").trim();if(!line)return;
   if(!header){header=csvFields(line).map(x=>x.toLowerCase());const t=["timestamp","datetime_utc","time","date","datetime"].find(n=>header.includes(n));ix=[header.indexOf(t),...["open","high","low","close"].map(n=>header.indexOf(n))];if(ix.some(i=>i<0))throw Error("Kolom CSV tidak lengkap: "+file.name);return}
   const a=csvFields(line);if(ix.some(i=>i>=a.length||a[i]===""))throw Error("Baris CSV tidak lengkap: "+file.name);
   const m=minute(a[ix[0]]),ohlc=ix.slice(1).map(j=>Number(a[j]));
   count++;local++;
   if(visit(m,...ohlc)===false)stop=true;
   if(count%100000===0)progress(count,file.name);
  };
  try{while(!stop){const {done,value}=await reader.read();if(done)break;carry+=value;let idx;while(!stop&&(idx=carry.indexOf("\n"))>=0){parse(carry.slice(0,idx));carry=carry.slice(idx+1)}}if(!stop&&carry)parse(carry)}
  finally{if(stop)await reader.cancel();reader.releaseLock()}
  if(!local&&!stop)throw Error("File kosong: "+file.name);
  progress(count,file.name);if(stop)break;
 }
}
self.onmessage=async(e)=>{try{
 const {files,opts,mode,from,to}=e.data;
 if(!files.length)throw Error("Pilih CSV M1.");
 const progress=(count,file)=>self.postMessage({type:"progress",count,file});
 if(mode==="chart"){
  const candles=[];await readFiles(files,(m,o,h,l,c)=>{if(m+1>to)return false;if(m+1>=from)candles.push([m+1,o,h,l,c]);if(candles.length>=1200)return false},progress);
  self.postMessage({type:"chart",candles});return;
 }
 const engine=createEngine(MODEL,opts),ring=new Array(600);let n=0;
 await readFiles(files,(m,o,h,l,c)=>{engine.step(m,o,h,l,c);if(m+1>=opts.start&&m+1<=opts.end){ring[n%600]=[m+1,o,h,l,c];n++}},progress);
 const candles=Array.from({length:Math.min(n,600)},(_,i)=>ring[(Math.max(0,n-600)+i)%600]);
 self.postMessage({type:"result",result:{...engine.result(),candles}});
}catch(err){self.postMessage({type:"error",message:String(err.message||err)})}};
