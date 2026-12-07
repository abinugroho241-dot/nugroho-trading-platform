from mtf60_v3_run import metrics,mc
import pandas as pd
j=pd.DataFrame({'pnl':[1.,-1.,2.],'lots':[.2,.2,.2]})
assert metrics(j)['pf']==3
assert metrics(j)['trades']==3
assert mc(j)==mc(j)
assert 0<=mc(j)['mc_loss']<=1
assert mc(pd.DataFrame({'pnl':[],'lots':[]}))=={}
