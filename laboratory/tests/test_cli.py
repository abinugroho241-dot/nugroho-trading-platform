import tempfile
import unittest
import json
from pathlib import Path
import pandas as pd
from trading_lab.cli import run_config

class CliTests(unittest.TestCase):
    def test_modes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            path=root/"bars.csv"
            pd.DataFrame({"timestamp":pd.date_range("2024-01-01",periods=20,tz="UTC"),
                          "open":range(100,120),"high":range(102,122),
                          "low":range(99,119),"close":range(101,121)}).to_csv(path,index=False)
            cfg={"data_path":str(path),"data":{"as_of":"2024-01-20T00:00:00Z",
                 "symbol":"TEST","market":"synthetic","source":"fixture","timeframe":"1d"},
                 "experiments":{"buy_and_hold":{}},"research":{"train_size":10,"test_size":5,"simulations":10}}
            run_config(cfg,root/"baseline")
            self.assertEqual({p.name for p in (root/"baseline").iterdir()},{"report.json","report.html","equity.csv"})
            report=json.loads((root/"baseline"/"report.json").read_text())
            self.assertEqual(report["data_quality"]["rows"],20)
            self.assertEqual(len(report["reports"][0]["bootstrap_by_fold"]),2)
            with self.assertRaises(FileExistsError):
                run_config(cfg,root/"baseline")
            cfg.update(mode="advanced",research={"strategy":"buy_and_hold","grid":{},"train_size":10,"test_size":5})
            run_config(cfg,root/"advanced")
            self.assertEqual(len(json.loads((root/"advanced"/"report.json").read_text())["folds"]),2)
            self.assertEqual({p.name for p in (root/"advanced").iterdir()},
                             {"report.json","summary.json","report.html","equity.csv"})
            summary=json.loads((root/"advanced"/"summary.json").read_text())
            self.assertEqual(summary["engine"],"advanced")
            self.assertEqual(len(summary["reports"][0]["bootstrap_by_fold"]),2)
            self.assertTrue(all(x["horizon"]==5 for x in summary["reports"][0]["bootstrap_by_fold"]))
