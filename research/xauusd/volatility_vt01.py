import glob,pathlib,itertools
import numpy as np,pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from numba import njit
out=pathlib.Path('/tmp/xauusd-vt01');out.mkdir(exist_ok=True)
files=sorted(f for f in glob.glob('/tmp/xau/**/*.csv',recursive=True) if 'XAUUSD_1m_' in f)
d=pd.concat([pd.read_csv(f,usecols=['timestamp','open','high','low','close','volume']) for f in files],ignore_index=True).drop_duplicates('timestamp').sort_values('timestamp')
d.index=pd.to_datetime(d.timestamp,unit='ms',utc=True);d=d.loc['2006':'2025'];d=d[(d.low>0)&(d.high>=d[['open','close','low']].max(axis=1))&(d.low<=d[['open','close','high']].min(axis=1))]
idx=d.index.asi8//60000000000; o,h,l,c=[d[k].to_numpy(dtype=float) for k in ['open','high','low','close']]
prev=d.groupby(d.index.normalize()).agg({'high':'max','low':'min'}).shift(1)
@njit
def outcomes(js,dirs,sl,tp):
 n=len(js); ends=np.empty(n,np.int64); gross=np.empty(n)
 for i in range(n):
  j=js[i]; s=dirs[i]; e=o[j]; stop=e-s*sl; target=e+s*tp; k=j; ex=c[j]
  for q in range(j,min(j+240,len(o))):
   if idx[q]//1440!=idx[j]//1440 or idx[q]-idx[j]>=240: break
   k=q;ex=c[q]
   if (s==1 and l[q]<=stop) or (s==-1 and h[q]>=stop):
    ex=min(stop,o[q]) if s==1 else max(stop,o[q]);break
   if (s==1 and h[q]>=target) or (s==-1 and l[q]<=target):
    ex=target;break
  ends[i]=k;gross[i]=s*(ex-e)
 return ends,gross
@njit
def sim(js,ends,gross,mask,sl,cost,start,finish,diagnostic=False,capital=250.):
 eq=capital;peak=eq;dd=0.;last=-1;wins=0;gp=0.;gl=0.;n=0;blocked=0;ledger=np.zeros((len(js),3))
 for i in range(len(js)):
  j=js[i]
  if j<start or j>=finish or ends[i]>=finish or not mask[i] or j<=last:continue
  oz=min(int(max(eq,0)*.01/(sl+cost)),int(max(eq,0)*100/o[j]))
  if diagnostic: oz=max(eq,0)*.01/(sl+cost)
  if oz<=0 or (not diagnostic and oz<1):blocked+=1;continue
  p=(gross[i]-cost)*oz;eq+=p;peak=max(peak,eq);dd=max(dd,(peak-eq)/peak);last=ends[i]
  ledger[n,0]=ends[i];ledger[n,1]=p;ledger[n,2]=eq;n+=1
  if p>0:wins+=1;gp+=p
  elif p<0:gl-=p
 return n,wins,eq,dd,gp,gl,blocked,ledger[:n]


rows = []
periods = {"IS": (2006, 2016), "OOS": (2016, 2023), "2023–2025": (2023, 2026)}
bounds = {year: d.index.searchsorted(pd.Timestamp(f"{year}-01-01", tz="UTC")) for year in range(2006, 2027)}
for tf in (5, 15, 30):
 m = d.resample(f"{tf}min").agg({"high": "max", "low": "min", "close": "last", "timestamp": "count"})
 m = m[m.timestamp == tf]
 ny = m.index.tz_convert("America/New_York")
 london = m.index.tz_convert("Europe/London")
 minute = ny.hour * 60 + ny.minute
 session = ((minute >= 510) & (minute < 720)) | ((london.hour >= 8) & (london.hour < 12))
 prior = m.close.shift()
 atr = pd.concat([m.high-m.low, (m.high-prior).abs(), (m.low-prior).abs()], axis=1).max(axis=1).rolling(14).mean()
 vol = atr / atr.rolling(100).median()
 momentum = m.close.pct_change(12)
 ema = m.close.ewm(span=48, adjust=False).mean()
 slope = ema.diff(6)
 raw = np.where((vol > 1.5) & (momentum > .001) & (slope > 0), 1,
       np.where((vol > 1.5) & (momentum < -.001) & (slope < 0), -1, 0))
 # VT01 adds only a previous-candle breakout confirmation.
 confirmed = ((raw == 1) & (m.close > m.high.shift())) | ((raw == -1) & (m.close < m.low.shift()))
 for name, signal in (("Baseline", raw), ("VT01", np.where(confirmed, raw, 0))):
  selected = np.flatnonzero((signal != 0) & session)
  positions = d.index.get_indexer(m.index[selected] + pd.Timedelta(minutes=tf))
  available = positions >= 0
  js = positions[available]
  for sl, rr in ((.5, 1.5), (2., 1.5)):
   ends, gross = outcomes(js, signal[selected[available]], sl, sl*rr)
   mask = np.ones(len(js), dtype=np.bool_)
   for capital in (100., 250.):
    for cost in (.42, .63):
     for period, (start, finish) in periods.items():
      left, right = bounds[start], bounds[finish]
      n,w,eq,dd,gp,gl,blocked,ledger = sim(js,ends,gross,mask,sl,cost,left,right,False,capital)
      signals = np.count_nonzero((js >= left) & (js < right) & (ends < right))
      days = pd.date_range(f"{start}-01-01", f"{finish-1}-12-31", tz="UTC")
      daily = pd.Series(ledger[:,1], index=d.index[ledger[:,0].astype(int)].normalize()).groupby(level=0).sum().reindex(days, fill_value=0)
      equity = capital + daily.cumsum()
      returns = daily / (equity - daily)
      returns = returns[returns.index.dayofweek < 5]
      sharpe = np.sqrt(252)*returns.mean()/returns.std() if returns.std() > 0 else np.nan
      key = dict(strategy=name, timeframe=tf, stop=sl, rr=rr, capital=capital, cost=cost, period=period)
      rows.append(dict(**key, signals=signals, trades=n, blocked=blocked, wins=w, win_rate=w/n if n else np.nan,
                       net=eq-capital, pf=gp/gl if gl else np.nan, drawdown=dd, sharpe=sharpe))
      if tf == 15 and cost == .42 and period == "OOS" and ((capital, sl) in ((100., .5), (250., 2.))):
       pd.DataFrame({"pnl":daily,"equity":equity}).to_csv(out / f"{name}_{capital:g}.csv")
result = pd.DataFrame(rows)
result.to_csv(out/"results.csv",index=False)
focus = result[(result.timeframe == 15) & (result.cost == .42) & (result.period == "OOS") &
               (((result.capital == 100) & (result.stop == .5)) | ((result.capital == 250) & (result.stop == 2)))]
print(focus.to_string(index=False), flush=True)
fig, axes = plt.subplots(2, 2, figsize=(12,7), layout="constrained")
for column, capital in enumerate((100,250)):
 for name, color in (("Baseline","#336a9b"),("VT01","#b45129")):
  data = pd.read_csv(out/f"{name}_{capital}.csv", index_col=0, parse_dates=True)
  axes[0,column].plot(data.index,data.equity,label=name,color=color)
  axes[1,column].plot(data.index,100*(data.equity/data.equity.cummax().clip(lower=capital)-1),label=name,color=color)
 axes[0,column].set_title(f"M15, modal USD {capital}, SL {0.5 if capital == 100 else 2}")
 axes[0,column].set_ylabel("Ekuitas (USD)")
 axes[1,column].set_ylabel("Drawdown akhir hari (%)")
 for ax in axes[:,column]:
  ax.grid(alpha=.2)
  ax.legend()
fig.suptitle("Volatility Trend XAUUSD · baseline vs VT01 · OOS 2016–2022")
fig.savefig(out/"VT01_Ekuitas_Drawdown.png", dpi=150)
