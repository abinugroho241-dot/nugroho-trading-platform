import {MODEL,createEngine} from "./engine.mjs";
function csvFields(line){let a=[],s="",quote=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quote&&line[i+1]==='"'){s+='"';i++}else quote=!quote}else if(c===","&&!quote){a.push(s.trim());s=""}else s+=c}a.push(s.trim());if(quote)throw Error("Quoted newline/invalid CSV not supported");return a}
function minute(v){let s=v.trim();let m;if(/^\d+$/.test(s)){const x=Number(s);m=x>1e12?x/60000:x>1e9?x/60:x}else{const iso=s.replace(" ","T");m=Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(iso)?iso:iso+"Z")/60000}if(!Number.isSafeInteger(m))throw Error("Timestamp must be an exact UTC minute: "+s);return m}
self.onmessage=async(e)=>{try{
 const {files,opts}=e.data;const engine=createEngine(MODEL,opts);let count=0;
 if(!files.length)throw Error("Pilih CSV M1.");
 for(const file of files){let carry="",header=null,ix=null;let local=0;const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
 const parse=line=>{line=line.replace(/^\uFEFF/,"").trim();if(!line)return;if(!header){header=csvFields(line).map(x=>x.toLowerCase());let t=["timestamp","datetime_utc","time","date","datetime"].find(n=>header.includes(n));ix=[header.indexOf(t),...["open","high","low","close"].map(n=>header.indexOf(n))];if(ix.some(i=>i<0))throw Error("Kolom CSV harus memuat timestamp/datetime_utc/time/date, open, high, low, close: "+file.name);return}
  const a=csvFields(line);if(ix.some(i=>i>=a.length||a[i]===""))throw Error("Baris CSV tidak lengkap: "+file.name);
  engine.step(minute(a[ix[0]]),...ix.slice(1).map(j=>Number(a[j])));count++;local++;if(count%100000===0)self.postMessage({type:"progress",count,file:file.name})
 };
 while(true){const {done,value}=await reader.read();if(done)break;carry+=value;let idx;while((idx=carry.indexOf("\n"))>=0){parse(carry.slice(0,idx));carry=carry.slice(idx+1)}}if(carry)parse(carry);if(!local)throw Error("File kosong: "+file.name);self.postMessage({type:"progress",count,file:file.name});
 }
 self.postMessage({type:"result",result:engine.result()});
}catch(err){self.postMessage({type:"error",message:String(err.message||err)})}};
