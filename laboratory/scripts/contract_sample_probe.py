import csv, io, json, hashlib
from urllib.request import urlopen
from pathlib import Path
from datetime import datetime, timezone

url="https://huggingface.co/datasets/lynx1231/historical-futures-data-sample/resolve/main/files.csv"
with urlopen(url,timeout=30) as r:
    raw=r.read(1000001)
if len(raw)>1000000: raise ValueError("Manifest too large")
rows=list(csv.DictReader(io.StringIO(raw.decode("utf-8"))))
out={"source":url,"sha256":hashlib.sha256(raw).hexdigest(),"manifest_only":True,"rights_verified":False,"roots":{}}
for root in ("ES","CL"):
    subset=[r for r in rows if r["root"]==root and r["frequency"]=="daily"]
    if not subset: raise ValueError("Missing root "+root)
    first=min(int(r["first_timestamp_ms"]) for r in subset)
    last=max(int(r["last_timestamp_ms"]) for r in subset)
    out["roots"][root]={"contracts":len(subset),"reported_rows":sum(int(r["row_count"]) for r in subset),"first":datetime.fromtimestamp(first/1000,timezone.utc).isoformat(),"last":datetime.fromtimestamp(last/1000,timezone.utc).isoformat(),"reported_invalid_ohlc":sum(int(r["invalid_ohlc_row_count"]) for r in subset),"twenty_year_verified":False}
Path("contract_sample_audit.json").write_text(json.dumps(out,indent=2))
print(json.dumps(out))
