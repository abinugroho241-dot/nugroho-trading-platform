import unittest
from trading_lab.monte_carlo import bootstrap_returns

class MonteCarloTests(unittest.TestCase):
    def test_reproducible(self):
        kwargs = dict(simulations=100, block_size=2, seed=7)
        self.assertEqual(bootstrap_returns([.1,-.05,.02], **kwargs),
                         bootstrap_returns([.1,-.05,.02], **kwargs))
    def test_constant_loss(self):
        r = bootstrap_returns([-.1], horizon=3, simulations=10)
        self.assertAlmostEqual(r["terminal_equity"]["p50"],7290)
        self.assertAlmostEqual(r["max_drawdown"]["p50"],.271)
        self.assertEqual(r["loss_frequency"],1)
    def test_ruin(self):
        r = bootstrap_returns([-1], simulations=10)
        self.assertEqual(r["terminal_equity"]["p50"],0)
        self.assertEqual(r["max_drawdown"]["p50"],1)
    def test_invalid(self):
        for returns in ([], [float("nan")], [-1.1]):
            with self.assertRaises(ValueError):
                bootstrap_returns(returns)
        with self.assertRaises(ValueError):
            bootstrap_returns([0], simulations=10000,horizon=10000)
