"""Capacity + program: rule precedence, green-space, undetermined handling."""

import unittest

from polis_feasibility.capacity import compute_capacity, parking_area
from polis_feasibility.models import (
    Parcel, ParkingType, PluRules, Program, ProductProgram, ProductType,
)
from polis_feasibility.program import compute_program


def _program(sdp=1800.0):
    return Program(products=[ProductProgram(
        product_type=ProductType.RESIDENTIAL_SALE, target_sdp_m2=sdp,
        avg_unit_shab_m2=54.0)], floor_to_floor_m=3.0)


class TestCapacity(unittest.TestCase):
    def test_emprise_overrides_ces(self):
        parcel = Parcel(terrain_area_m2=1000.0)
        plu = PluRules(ces=0.5, emprise_max_m2=300.0, niveaux_max=3)
        cap = compute_capacity(parcel, plu, _program())
        self.assertEqual(cap.footprint_m2, 300.0)   # emprise_max wins over ces×terrain=500
        self.assertEqual(cap.n_levels, 3)
        self.assertEqual(cap.sdp_max_m2, 900.0)

    def test_niveaux_wins_over_hauteur(self):
        parcel = Parcel(terrain_area_m2=1000.0)
        plu = PluRules(ces=0.5, hauteur_max_m=30.0, niveaux_max=4)
        cap = compute_capacity(parcel, plu, _program())
        self.assertEqual(cap.n_levels, 4)   # not floor(30/3)=10

    def test_setback_footprint_binds(self):
        parcel = Parcel(terrain_area_m2=1000.0, footprint_after_setbacks_m2=350.0)
        plu = PluRules(ces=0.5, niveaux_max=2)
        cap = compute_capacity(parcel, plu, _program())
        self.assertEqual(cap.footprint_m2, 350.0)   # min(500, 350)

    def test_undetermined_height_zeroes_sdp(self):
        parcel = Parcel(terrain_area_m2=1000.0)
        plu = PluRules(ces=0.5)   # no height, no niveaux
        cap = compute_capacity(parcel, plu, _program())
        self.assertEqual(cap.n_levels, 0)
        self.assertEqual(cap.sdp_max_m2, 0.0)
        self.assertTrue(any("undetermined" in n.lower() for n in cap.notes))

    def test_surface_parking_eats_green(self):
        parcel = Parcel(terrain_area_m2=1000.0)
        plu = PluRules(ces=0.5, niveaux_max=4, pleine_terre_pct=0.2,
                       stationnement_per_logement=1.0)
        prog = compute_program(_program(), plu, sdp_max_m2=2000.0)
        surf = parking_area(prog.parking_spaces, ParkingType.SURFACE)
        cap = compute_capacity(parcel, plu, _program(), surface_parking_area_m2=surf)
        # 30 spaces × 25 m² = 750 m²; 1000 − 500 − 750 = −250 < 200 required
        self.assertFalse(cap.green_ok)

    def test_sdp_cap_applies(self):
        parcel = Parcel(terrain_area_m2=1000.0)
        plu = PluRules(ces=0.5, niveaux_max=4, sdp_max_m2=1500.0)
        cap = compute_capacity(parcel, plu, _program())
        self.assertEqual(cap.sdp_max_m2, 1500.0)   # capped below 500×4=2000


class TestProgram(unittest.TestCase):
    def test_program_fit_and_parking(self):
        plu = PluRules(stationnement_per_logement=1.5)
        prog = compute_program(_program(1800.0), plu, sdp_max_m2=2000.0)
        self.assertEqual(prog.program_fit, 0.9)
        self.assertEqual(prog.n_logements, 30.0)
        self.assertEqual(prog.parking_spaces, 45.0)   # 1.5 × 30

    def test_annexes_weighted(self):
        prog = Program(products=[ProductProgram(
            product_type=ProductType.RESIDENTIAL_SALE, target_sdp_m2=1000.0,
            avg_unit_shab_m2=50.0, shab_efficiency=0.9,
            annexes_m2_per_unit=6.0, annexes_value_weight=0.5)])
        r = compute_program(prog, PluRules(), sdp_max_m2=2000.0)
        # SHAB=900, units=18, annexes=18×6×0.5=54 -> sellable=954
        self.assertEqual(r.shab_m2, 900.0)
        self.assertEqual(r.sellable_m2, 954.0)


if __name__ == "__main__":
    unittest.main()
