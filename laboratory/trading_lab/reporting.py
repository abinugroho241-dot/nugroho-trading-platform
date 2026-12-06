"""Offline HTML and CSV exports for independent OOS folds."""
import csv
import io
import json
from html import escape

def export_csv(report):
    out=io.StringIO()
    writer=csv.writer(out)
    writer.writerow(["strategy","fold","timestamp","equity","drawdown"])
    for experiment in report["reports"]:
        for i,fold in enumerate(experiment["folds"],1):
            peak=report["assumptions"]["capital_per_fold"]
            for p in fold.get("equity",[]):
                peak=max(peak,p["value"])
                writer.writerow([experiment["strategy"],i,p["timestamp"],p["value"],1-p["value"]/peak])
    return out.getvalue()

def render_html(report):
    data=json.dumps(report,allow_nan=False).replace("<","\\u003c").replace(">","\\u003e").replace("&","\\u0026")
    return """<!doctype html><html lang="en"><meta charset="utf-8">
<title>Trading Research Laboratory</title>
<style>body{font:16px system-ui;max-width:1000px;margin:32px auto;padding:16px;color:#172033}select,button{padding:8px}svg{width:100%;height:auto;border:1px solid #ccc}pre{white-space:pre-wrap}label{display:inline-block;margin:8px}</style>
<h1>Trading Research Laboratory</h1><p>Research only. Independent flat-start OOS folds; not a continuous portfolio or forecast.</p>
<label>Strategy <select id="strategy"></select></label><label>Fold <select id="fold"></select></label>
<h2>Equity</h2><svg id="equity" viewBox="0 0 800 220"></svg>
<h2>Drawdown</h2><svg id="dd" viewBox="0 0 800 220"></svg>
<h2>Metrics and assumptions</h2><pre id="metrics"></pre>
<script type="application/json" id="data">""" + data + """</script>
<script>
const r=JSON.parse(document.getElementById('data').textContent), s=document.getElementById('strategy'), f=document.getElementById('fold');
function options(el,labels){el.replaceChildren(...labels.map((x,i)=>new Option(x,i)));}
function plot(id,values){const svg=document.getElementById(id);svg.replaceChildren();if(!values.length)return;
const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
const p=document.createElementNS('http://www.w3.org/2000/svg','polyline');
p.setAttribute('points',values.map((v,i)=>[40+720*i/Math.max(1,values.length-1),190-160*(v-lo)/span].join(',')).join(' '));p.setAttribute('fill','none');p.setAttribute('stroke','#2563eb');p.setAttribute('stroke-width','2');svg.append(p);
for(const [y,v] of [[20,hi],[210,lo]]){const t=document.createElementNS('http://www.w3.org/2000/svg','text');t.setAttribute('x',40);t.setAttribute('y',y);t.textContent=v.toFixed(4);svg.append(t);}}
function draw(){const e=r.reports[Number(s.value)],fold=e.folds[Number(f.value)],v=(fold.equity||[]).map(p=>p.value);let peak=r.assumptions.capital_per_fold;
plot('equity',v);plot('dd',v.map(x=>{peak=Math.max(peak,x);return 1-x/peak;}));
document.getElementById('metrics').textContent=JSON.stringify({strategy:e.strategy,fold:fold.selected,metrics:fold.metrics,tail_risk:e.tail_risk,bootstrap:e.bootstrap,assumptions:r.assumptions,limitations:r.limitations},null,2);}
function reset(){options(f,r.reports[Number(s.value)].folds.map((x,i)=>'Fold '+(i+1)+' | '+x.test_start+' — '+x.test_end));draw();}
options(s,r.reports.map(x=>x.strategy));s.onchange=reset;f.onchange=draw;reset();
</script></html>"""
