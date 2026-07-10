"""Investment (rental DCF) — NOI, exit value, yield-on-cost, IRR consistency."""

import unittest

from polis_feasibility.finance import npv
from polis_feasibility.models import (
    Costs, Finance, Market, Parcel, ParkingType, PluRules,
    Program, ProductProgram, ProductType, Verdict,
)
from polis_feasibility import assess


def build_rental():
    parcel = Parcel(terrain_area_m2=1000.0)
    plu = PluRules(ces=0.5, niveaux_max=3)   # footprint 500, sdp_max 1500
    program = Program(products=[ProductProgram(
        product_type=ProductType.RESIDENTIAL_RENT, target_sdp_m2=1000.0,
        shab_efficiency=0.90)], floor_to_floor_m=3.0)
    costs = Costs(
        cost_per_m2_by_product={ProductType.RESIDENTIAL_RENT: 1700.0},
        moe_pct=0.12, bureau_controle_pct=0.01, assurance_do_pct=0.015,
        autres_fees_pct=0.005, contingency_pct=0.05,
        ta_valeur_forfaitaire_m2=900.0, ta_taux_commune=0.03, ta_taux_departement=0.025)
    market = Market(
        rent_per_m2_yr_by_product={ProductType.RESIDENTIAL_RENT: 200.0},
        cap_rate=0.045, tva_rate=0.20)
    finance = Finance(land_price_asking=1_000_000.0, hold_years=10,
                      discount_rate=0.08, hurdle_irr=0.12, required_yield_on_cost=0.06)
    return parcel, plu, program, costs, market, finance


class TestInvestment(unittest.TestCase):
    def setUp(self):
        self.r = assess(*build_rental(), parking_type=ParkingType.SOUS_SOL,
                        mode="investment")

    def test_noi_and_exit(self):
        inv = self.r.investment
        self.assertEqual(inv.noi, 180_000.0)          # 900 m² × 200 €/m²
        self.assertEqual(inv.exit_value, 4_000_000.0)  # 180 000 / 0.045

    def test_cost_total_to_the_euro(self):
        # travaux 1 700 000; fees 255 000; TA 1000×900×0.055=49 500;
        # aléas (1 700 000+255 000)×0.05 = 97 750; total 2 102 250
        self.assertEqual(self.r.costs.cost_total, 2_102_250.0)

    def test_yield_on_cost(self):
        inv = self.r.investment
        # 180 000 / (2 102 250 + 1 000 000)
        self.assertAlmostEqual(inv.yield_on_cost, 180_000.0 / 3_102_250.0, places=6)

    def test_irr_consistency(self):
        inv = self.r.investment
        self.assertIsNotNone(inv.irr)
        # irr is stored rounded to 6 dp; on a ~€3.1M DCF the residual NPV at that
        # rounded rate is a few euros — validate the root to <€50, not to the cent.
        self.assertLess(abs(npv(inv.irr, inv.cashflow)), 50.0)

    def test_verdict_not_go_when_yield_below_required(self):
        # yield ~5.8% < 6% required -> economic gate fails
        self.assertNotEqual(self.r.verdict, Verdict.GO)
        self.assertFalse(self.r.economic_ok)


if __name__ == "__main__":
    unittest.main()
