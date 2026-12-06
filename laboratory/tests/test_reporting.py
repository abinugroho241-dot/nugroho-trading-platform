import csv
import io
import json
import unittest
import pandas as pd
from trading_lab.pipeline import research
from trading_lab.reporting import export_csv, render_html

class ReportingTests(unittest.TestCase):
    def setUp(self):
        bars=pd.DataFrame({"timestamp":pd.date_range("2024-01-01",periods=20,tz="UTC"),
                           "open":range(100,120),"close":range(101,121)})
        self.report=research(bars,{"buy_and_hold":{}},train_size=10,test_size=5,simulations=10)
    def test_csv(self):
        rows=list(csv.DictReader(io.StringIO(export_csv(self.report))))
        self.assertEqual(len(rows),10)
        self.assertEqual(rows[0]["fold"],"1")
        self.assertEqual(float(rows[0]["equity"]),10000)
    def test_html(self):
        self.report["limitations"].append("</script><script>alert(1)</script>")
        html=render_html(self.report)
        self.assertNotIn("</script><script>alert(1)",html)
        data=html.split('id="data">',1)[1].split("</script>",1)[0]
        self.assertEqual(json.loads(data),self.report)
