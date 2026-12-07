import unittest
from audit_engine_v1 import *
class TestExecution(unittest.TestCase):
 def test_min_lot(self):
  self.assertEqual(lot_size(250,1.21,2000),.01)
  self.assertEqual(lot_size(250,1.22,2000),0)
 def test_nan(self):self.assertEqual(lot_size(250,float('nan'),2000),0)
 def test_bid_ask(self):
  self.assertAlmostEqual(entry_price(2000,1,.32,.04),2000.36)
  self.assertAlmostEqual(entry_price(2000,-1,.32,.04),1999.96)
 def test_double_touch(self):self.assertEqual(exit_bar(2000,2003,1998,1,1999,2002,.32,.04),(1998.96,'SL'))
 def test_gap(self):self.assertEqual(exit_bar(1998,2003,1997,1,1999,2002,.32,.04),(1997.96,'SL_GAP'))
 def test_open_tp_priority(self):self.assertEqual(exit_bar(2003,2004,1998,1,1999,2002,.32,.04),(2002,'TP'))
 def test_short_ask(self):self.assertEqual(exit_bar(2000,2001,1999,-1,2001.2,1998,.32,.04),(2001.24,'SL'))
if __name__=='__main__':unittest.main()
