"""GOLDEN CASE — a hand-worked promoteur bilan that must reproduce to the euro.

Operation "Résidence Les Tilleuls" — small residential-for-sale, worked entirely
by hand below. Every intermediate is an exact figure; the engine must match each
to the cent. Bullet cashflow phasing (all cost drawn at month 1, all revenue at
month 24) is used so frais financiers has a closed form — S-curve phasing is
exercised separately in test_finance.py.

────────────────────────────────────────────────────────────────────────────
INPUTS
  Parcel   terrain 1 000 m², no demolition.
  PLU      CES 0.50 · hauteur_max 12 m · gabarit 1.0 · pleine terre 20 %
           · 1 place de stationnement / logement.  floor_to_floor 3.0 m.
  Program  residential_sale · SdP cible 1 800 m² · SHAB eff 0.90
           · logement moyen 54 m² SHAB · pas d'annexes.
  Parking  sous-sol (n'entame pas la pleine terre).
  Costs    travaux 1 800 €/m² SdP · parking sous-sol 25 000 €/place · VRD 100 000 €
           · honoraires 15 % (MOE 12 + CT 1 + DO 1.5 + autres 0.5)
           · aléas 5 % · TA valeur forfaitaire 900 €/m², taux 3.0 + 2.5 = 5.5 %,
             forfait parking 3 000 €/place.
  Market   vente 5 500 €/m² TTC (surface vendable) · parking 15 000 €/place TTC · TVA 20 %.
  Finance  charge foncière demandée 900 000 € · 100 % dette · taux 6 %/an
           · durée 24 mois · commercialisation 4 % du CA TTC · marge cible 10 % du CA HT.

CAPACITY
  footprint   = 0.50 × 1 000                       =   500 m²
  n_levels    = floor(12 / 3.0)                    =     4
  SdP max     = 500 × 4 × 1.0                       = 2 000 m²
  green req   = 0.20 × 1 000                        =   200 m²
  green avail = 1 000 − 500 − 0 (sous-sol)          =   500 m²   → OK

PROGRAM
  SHAB        = 1 800 × 0.90                        = 1 620 m²
  logements   = 1 620 / 54                          =    30
  sellable    = 1 620 + 0                           = 1 620 m²
  parking     = 1 × 30                              =    30 places
  program_fit = 1 800 / 2 000                       =   0.90    → feasible

COSTS (€ HT)
  travaux bât = 1 800 × 1 800                        = 3 240 000
  parking     = 30 × 25 000                          =   750 000
  VRD                                                =   100 000
  travaux tot                                        = 4 090 000
  honoraires  = 4 090 000 × 0.15                      =   613 500
  TA bâti     = 1 800 × 900 × 0.055                   =    89 100
  TA parking  = 30 × 3 000 × 0.055                    =     4 950
  TA total                                           =    94 050
  aléas       = (4 090 000 + 613 500) × 0.05          =   235 175
  cost_total  = 4 090 000 + 613 500 + 94 050 + 235 175 = 5 032 725

REVENUE
  ventes      = 1 620 × 5 500                         = 8 910 000  TTC
  parking     = 30 × 15 000                           =   450 000  TTC
  CA TTC                                              = 9 360 000
  CA HT       = 9 360 000 / 1.20                       = 7 800 000

BILAN (marge sur charge foncière demandée)
  commercial. = 0.04 × 9 360 000 (TTC)                =   374 400
  frais fin.  = (900 000 + 5 032 725) × 0.06/12 × 24   =   711 927
              = 5 932 725 × 0.12
  MARGE       = 7 800 000 − 5 032 725 − 374 400
                − 711 927 − 900 000                    =   780 948
  marge %     = 780 948 / 7 800 000                    = 10.0122 %   → ≥ 10 %  ✓

RESIDUAL LAND VALUE (compte à rebours, marge cible 10 %)
  target marge = 0.10 × 7 800 000                     =   780 000
  frais fin(0) = 5 032 725 × 0.12                       =   603 927
  admissible   = 7 800 000 − 5 032 725 − 374 400
                 − 603 927 − 780 000                   = 1 008 948
  → 1 008 948 ≥ 900 000 demandé  → foncier abordable  ✓  → VERDICT: GO
────────────────────────────────────────────────────────────────────────────
"""

import unittest

from polis_feasibility import (
    Costs, Finance, Market, Parcel, ParkingType, PluRules,
    Program, ProductProgram, ProductType, Verdict, assess,
)


def build_golden():
    parcel = Parcel(terrain_area_m2=1000.0, frontage_m=25.0, existing_building_m2=0.0)
    plu = PluRules(
        ces=0.50, hauteur_max_m=12.0, gabarit_factor=1.0,
        pleine_terre_pct=0.20, stationnement_per_logement=1.0,
    )
    program = Program(
        products=[ProductProgram(
            product_type=ProductType.RESIDENTIAL_SALE,
            target_sdp_m2=1800.0, avg_unit_shab_m2=54.0, shab_efficiency=0.90,
        )],
        floor_to_floor_m=3.0,
    )
    costs = Costs(
        cost_per_m2_by_product={ProductType.RESIDENTIAL_SALE: 1800.0},
        parking_cost_sous_sol=25000.0, vrd_cost=100000.0,
        moe_pct=0.12, bureau_controle_pct=0.01, assurance_do_pct=0.015,
        autres_fees_pct=0.005, contingency_pct=0.05,
        ta_valeur_forfaitaire_m2=900.0, ta_taux_commune=0.03,
        ta_taux_departement=0.025, ta_forfait_parking=3000.0,
    )
    market = Market(
        sale_price_per_m2_by_product={ProductType.RESIDENTIAL_SALE: 5500.0},
        parking_sale_price=15000.0, tva_rate=0.20,
    )
    finance = Finance(
        land_price_asking=900000.0, debt_ratio=1.0, interest_rate=0.06,
        duration_months=24, commercialisation_pct=0.04, target_margin_pct=0.10,
    )
    return parcel, plu, program, costs, market, finance


class TestGoldenBilan(unittest.TestCase):
    def setUp(self):
        args = build_golden()
        self.r = assess(*args, parking_type=ParkingType.SOUS_SOL)

    def test_capacity(self):
        c = self.r.capacity
        self.assertEqual(c.footprint_m2, 500.0)
        self.assertEqual(c.n_levels, 4)
        self.assertEqual(c.sdp_max_m2, 2000.0)
        self.assertEqual(c.green_required_m2, 200.0)
        self.assertEqual(c.green_available_m2, 500.0)
        self.assertTrue(c.green_ok)

    def test_program(self):
        p = self.r.program
        self.assertEqual(p.shab_m2, 1620.0)
        self.assertEqual(p.n_logements, 30.0)
        self.assertEqual(p.sellable_m2, 1620.0)
        self.assertEqual(p.parking_spaces, 30.0)
        self.assertEqual(p.program_fit, 0.9)

    def test_costs_to_the_euro(self):
        c = self.r.costs
        self.assertEqual(c.travaux, 4_090_000.0)
        self.assertEqual(c.fees, 613_500.0)
        self.assertEqual(c.taxe_amenagement, 94_050.0)
        self.assertEqual(c.contingency, 235_175.0)
        self.assertEqual(c.cost_total, 5_032_725.0)

    def test_revenue_to_the_euro(self):
        rev = self.r.revenue
        self.assertEqual(rev.revenue_ttc, 9_360_000.0)
        self.assertEqual(rev.revenue_ht, 7_800_000.0)

    def test_bilan_to_the_euro(self):
        b = self.r.bilan
        self.assertEqual(b.commercialisation, 374_400.0)
        self.assertEqual(b.frais_financiers, 711_927.0)
        self.assertEqual(b.marge, 780_948.0)
        self.assertEqual(b.marge_pct, round(780_948.0 / 7_800_000.0, 6))
        self.assertEqual(b.charge_fonciere_admissible, 1_008_948.0)
        self.assertTrue(b.land_affordable)

    def test_verdict(self):
        self.assertEqual(self.r.verdict, Verdict.GO)
        self.assertTrue(self.r.regulatory_ok)
        self.assertTrue(self.r.economic_ok)
        # binding = the thin margin, not a passing boolean gate
        self.assertTrue(self.r.binding_constraint.startswith("marge"))


if __name__ == "__main__":
    unittest.main()
