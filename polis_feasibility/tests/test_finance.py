"""Finance math: closed-form frais financiers, S-curve monotonicity, IRR/NPV."""

import unittest

from polis_feasibility.finance import compute_promoteur_finance, irr, npv
from polis_feasibility.models import Finance


class TestFrais(unittest.TestCase):
    def test_bullet_closed_form(self):
        # base = land + cost = 100 000 + 900 000 = 1 000 000; 6%/12 × 24 months
        # frais = 1 000 000 × 0.005 × 24 = 120 000, revenue at month 24 only.
        f = Finance(land_price_asking=100_000.0, debt_ratio=1.0,
                    interest_rate=0.06, duration_months=24)
        r = compute_promoteur_finance(cost_total=900_000.0, land_price=100_000.0,
                                      revenue=2_000_000.0, finance=f)
        self.assertEqual(r.frais_financiers, 120_000.0)
        self.assertEqual(r.peak_debt, 1_000_000.0)

    def test_debt_ratio_scales_interest(self):
        f = Finance(land_price_asking=0.0, debt_ratio=0.5,
                    interest_rate=0.06, duration_months=24)
        r = compute_promoteur_finance(1_000_000.0, 0.0, 2_000_000.0, f)
        self.assertEqual(r.frais_financiers, 60_000.0)  # half of 120 000

    def test_scurve_costs_less_than_bullet(self):
        # Spreading construction draws over the build reduces average debt,
        # hence interest, versus drawing everything up front.
        bullet = Finance(interest_rate=0.06, duration_months=24)
        spread = Finance(interest_rate=0.06, duration_months=24,
                         construction_curve=[1 / 12] * 12)
        rb = compute_promoteur_finance(1_200_000.0, 0.0, 2_000_000.0, bullet)
        rs = compute_promoteur_finance(1_200_000.0, 0.0, 2_000_000.0, spread)
        self.assertLess(rs.frais_financiers, rb.frais_financiers)


class TestIRRNPV(unittest.TestCase):
    def test_npv_zero_rate(self):
        self.assertAlmostEqual(npv(0.0, [-100, 60, 60]), 20.0, places=9)

    def test_irr_simple(self):
        # -100 now, +110 in one year -> IRR = 10%
        self.assertAlmostEqual(irr([-100, 110]), 0.10, places=6)

    def test_irr_two_period(self):
        # -1000, +500, +600 -> irr solves 500/(1+r) + 600/(1+r)^2 = 1000
        r = irr([-1000, 500, 600])
        self.assertAlmostEqual(npv(r, [-1000, 500, 600]), 0.0, places=6)

    def test_irr_none_when_no_sign_change(self):
        self.assertIsNone(irr([100, 200, 300]))


if __name__ == "__main__":
    unittest.main()
