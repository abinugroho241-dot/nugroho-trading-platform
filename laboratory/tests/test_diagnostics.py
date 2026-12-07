import unittest
import math
from trading_lab.diagnostics import parameter_stability

class ParameterStabilityTests(unittest.TestCase):
    def test_reports_selection_frequency_and_entropy_without_verdict(self):
        result=parameter_stability([
            {"params":{"fast":5,"mode":"a"}},
            {"selected":{"params":{"fast":5,"mode":"b"}}},
            {"params":{"fast":10,"mode":"a"}},
        ])
        self.assertEqual(result["status"],"descriptive")
        self.assertFalse(result["parameters"]["fast"]["stable_selection"])
        self.assertAlmostEqual(result["parameters"]["fast"]["dominant_share"],2/3)
        expected=-(2/3*math.log(2/3)+1/3*math.log(1/3))/math.log(2)
        self.assertAlmostEqual(result["parameters"]["fast"]["normalized_entropy"],expected)
        self.assertTrue(result["parameters"]["mode"]["stable_selection"] is False)
        self.assertIn("does not establish predictive validity",result["interpretation"])

    def test_empty_and_stable_folds(self):
        self.assertEqual(parameter_stability([])["status"],"unavailable")
        stable=parameter_stability([{"params":{"lookback":20}}]*3)
        self.assertTrue(stable["parameters"]["lookback"]["stable_selection"])
        self.assertEqual(stable["parameters"]["lookback"]["normalized_entropy"],0)

    def test_rejects_non_object_params(self):
        with self.assertRaises(ValueError):
            parameter_stability([{"params":[1,2]}])
