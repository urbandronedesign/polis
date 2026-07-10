"""French default assumptions — editable, indicative, and sourced.

These are *assumptions*, clearly separated from authoritative PLU facts. Values
are order-of-magnitude studio defaults; override per project. Taxe d'aménagement
uses the official annual *valeurs forfaitaires* (revised each year by arrêté).

Sources (to be re-checked yearly):
  * Taxe d'aménagement valeurs forfaitaires — Code de l'urbanisme art. L.331-11,
    annual arrêté (service-public.fr / impots.gouv.fr).
  * Fee ranges — studio benchmarks (MOE, contrôle technique, assurance DO).
  * Construction €/m2 — FFB / Batiprix order-of-magnitude; enter real figures.
"""

from __future__ import annotations

from .models import Costs, Finance, Market, ProductType

# Taxe d'aménagement — valeur forfaitaire par m² de surface taxable.
# (Illustrative constants; replace with the current-year arrêté values.)
TA_VALEUR_FORFAITAIRE_HORS_IDF = 930.0   # €/m² (indicative, hors Île-de-France)
TA_VALEUR_FORFAITAIRE_IDF = 1054.0       # €/m² (indicative, Île-de-France)
TA_FORFAIT_PARKING_DEFAULT = 3_000.0     # €/emplacement non compris dans la SdP

# Approximate average parking footprint incl. circulation.
PARKING_AREA_PER_SPACE_M2 = 25.0


def default_costs(idf: bool = False) -> Costs:
    """Studio default cost assumptions. Replace €/m² with real benchmarks."""
    return Costs(
        cost_per_m2_by_product={
            ProductType.RESIDENTIAL_SALE: 1_800.0,
            ProductType.RESIDENTIAL_RENT: 1_700.0,
            ProductType.OFFICE: 1_600.0,
            ProductType.RETAIL: 1_300.0,
        },
        parking_cost_surface=8_000.0,
        parking_cost_sous_sol=25_000.0,
        vrd_cost=0.0,
        demolition_cost_per_m2=150.0,
        moe_pct=0.12,
        bureau_controle_pct=0.01,
        assurance_do_pct=0.015,
        autres_fees_pct=0.005,
        contingency_pct=0.05,
        ta_valeur_forfaitaire_m2=(TA_VALEUR_FORFAITAIRE_IDF if idf
                                  else TA_VALEUR_FORFAITAIRE_HORS_IDF),
        ta_taux_commune=0.03,
        ta_taux_departement=0.025,
        ta_forfait_parking=TA_FORFAIT_PARKING_DEFAULT,
    )


def default_market() -> Market:
    return Market(
        sale_price_per_m2_by_product={
            ProductType.RESIDENTIAL_SALE: 4_500.0,
        },
        parking_sale_price=15_000.0,
        rent_per_m2_yr_by_product={
            ProductType.RESIDENTIAL_RENT: 180.0,
            ProductType.OFFICE: 220.0,
            ProductType.RETAIL: 250.0,
        },
        charges_non_recup=0.0,
        cap_rate=0.045,
        tva_rate=0.20,
    )


def default_finance() -> Finance:
    return Finance(
        land_price_asking=0.0,
        equity_ratio=0.0,
        debt_ratio=1.0,
        interest_rate=0.06,
        duration_months=24,
        commercialisation_pct=0.04,
        target_margin_pct=0.10,
        hurdle_irr=0.12,
        discount_rate=0.08,
        required_yield_on_cost=0.06,
        hold_years=10,
    )
