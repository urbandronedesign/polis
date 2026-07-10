"""Verdict logic: NO_GO on regulatory fail, MARGINAL band, destination gate."""

import unittest

from polis_feasibility import ParkingType, ProductType, Verdict, assess
from polis_feasibility.models import PluRules
from .test_golden_bilan import build_golden


class TestVerdicts(unittest.TestCase):
    def test_no_go_when_program_over_envelope(self):
        parcel, plu, program, costs, market, finance = build_golden()
        program.products[0].target_sdp_m2 = 2500.0   # > sdp_max 2000
        r = assess(parcel, plu, program, costs, market, finance,
                   parking_type=ParkingType.SOUS_SOL)
        self.assertEqual(r.verdict, Verdict.NO_GO)
        self.assertFalse(r.regulatory_ok)
        self.assertTrue(r.binding_constraint.startswith("program_fit"))

    def test_no_go_when_use_not_allowed(self):
        parcel, plu, program, costs, market, finance = build_golden()
        plu = PluRules(
            ces=0.5, hauteur_max_m=12.0, pleine_terre_pct=0.20,
            stationnement_per_logement=1.0,
            destinations_autorisees=[ProductType.OFFICE],   # residential not allowed
        )
        r = assess(parcel, plu, program, costs, market, finance,
                   parking_type=ParkingType.SOUS_SOL)
        self.assertEqual(r.verdict, Verdict.NO_GO)
        self.assertTrue(r.binding_constraint.startswith("destination"))

    def test_marginal_band(self):
        # raise land to 910 000 -> marge ~9.87% (within 2% of 10% target) -> MARGINAL
        parcel, plu, program, costs, market, finance = build_golden()
        finance.land_price_asking = 910_000.0
        r = assess(parcel, plu, program, costs, market, finance,
                   parking_type=ParkingType.SOUS_SOL)
        self.assertEqual(r.bilan.marge, 769_748.0)
        self.assertEqual(r.verdict, Verdict.MARGINAL)
        self.assertTrue(r.binding_constraint.startswith("marge"))

    def test_surface_parking_breaks_green_no_go(self):
        parcel, plu, program, costs, market, finance = build_golden()
        r = assess(parcel, plu, program, costs, market, finance,
                   parking_type=ParkingType.SURFACE)   # 30×25=750 m² eats green
        self.assertFalse(r.capacity.green_ok)
        self.assertEqual(r.verdict, Verdict.NO_GO)


if __name__ == "__main__":
    unittest.main()
