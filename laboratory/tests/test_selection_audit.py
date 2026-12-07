import unittest

import pandas as pd

from trading_lab.evaluation import selection_audit


def report(name, profits):
    dates = pd.date_range("2025-01-01", periods=len(profits), tz="UTC")
    return {
        "strategy": name, "complete": True,
        "folds": [
            {"test_start": time.isoformat(), "test_end": time.isoformat(),
             "metrics": {"net_profit": profit}}
            for time, profit in zip(dates, profits)
        ],
    }


class SelectionAuditTests(unittest.TestCase):
    def test_joint_resampling_is_reproducible_and_preserves_pairing(self):
        baseline = report("baseline", [0, 1] * 6)
        better = report("better", [20, 22] * 6)
        worse = report("worse", [0, -1] * 6)
        reports = [baseline, better, worse]
        result = selection_audit(reports, baseline="baseline", block_size=3, simulations=99)
        repeat = selection_audit(reports, baseline="baseline", block_size=3, simulations=99)
        self.assertEqual(result, repeat)
        self.assertEqual(result["status"], "evaluated")
        self.assertEqual(result["family_size"], 2)
        self.assertEqual(result["family_p_value"], 0.01)
        self.assertEqual(result["comparisons"][0]["mean_paired_oos_profit_delta"], 20.5)
        self.assertEqual(result["comparisons"][1]["max_statistic_adjusted_p"], 1.0)

    def test_does_not_drop_missing_windows_or_invent_dependent_samples(self):
        baseline = report("baseline", [0] * 8)
        model = report("model", [1] * 7)
        result = selection_audit([baseline, model], baseline="baseline", block_size=2)
        self.assertEqual(result["status"], "incomplete_paired_family")
        model = report("model", [1] * 8)
        result = selection_audit([baseline, model], baseline="baseline", block_size=5)
        self.assertEqual(result["status"], "insufficient_folds")

    def test_duplicate_strategy_ids_rejected(self):
        baseline = report("baseline", [0] * 8)
        duplicate = report("baseline", [1] * 8)
        with self.assertRaisesRegex(ValueError, "unique"):
            selection_audit([baseline, duplicate], baseline="baseline", block_size=2)
        model = report("model", [1] * 8)
        with self.assertRaisesRegex(ValueError, "unique"):
            selection_audit([baseline, model, model], baseline="baseline", block_size=2)

    def test_overflowing_paired_delta_rejected(self):
        baseline = report("baseline", [-1e308] * 8)
        model = report("model", [1e308] * 8)
        with self.assertRaisesRegex(ValueError, "finite"):
            selection_audit([baseline, model], baseline="baseline", block_size=2)
