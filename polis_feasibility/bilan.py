"""Promoteur balance (for-sale) — margin-given-land AND residual land value.

    commercialisation = commercialisation_pct × revenue_TTC
    marge   = revenue_HT − cost_total − commercialisation − frais_financiers − land
    marge_% = marge / revenue_HT

Residual land value (compte à rebours) — solve land such that marge hits target:
    charge_fonciere_admissible =
        revenue_HT − cost_total − commercialisation − frais_financiers(land=0) − target_margin
Land is affordable iff admissible ≥ land_price_asking.
"""

from __future__ import annotations

from .finance import compute_promoteur_finance
from .models import Bilan, CostBreakdown, Finance, Line, RevenueResult


def compute_bilan(
    revenue: RevenueResult,
    costs: CostBreakdown,
    finance: Finance,
) -> Bilan:
    lines: list[Line] = []

    commercialisation = finance.commercialisation_pct * revenue.revenue_ttc
    lines.append(Line("commercialisation", commercialisation,
                      f"{finance.commercialisation_pct} × revenue_TTC {revenue.revenue_ttc}"))

    # --- margin given the asking land ---
    fin = compute_promoteur_finance(
        cost_total=costs.cost_total,
        land_price=finance.land_price_asking,
        revenue=revenue.revenue_ht,
        finance=finance,
    )
    frais = fin.frais_financiers
    marge = (revenue.revenue_ht - costs.cost_total - commercialisation
             - frais - finance.land_price_asking)
    marge_pct = (marge / revenue.revenue_ht) if revenue.revenue_ht else 0.0
    lines.append(Line("frais financiers", frais, "monthly cashflow on land+costs"))
    lines.append(Line("marge", marge,
                      "revenue_HT − cost_total − commercialisation − frais − land"))
    lines.append(Line("marge_pct", marge_pct, "marge / revenue_HT", "ratio"))

    # --- residual land value (compte à rebours) ---
    target_margin = finance.target_margin_pct * revenue.revenue_ht
    fin_noland = compute_promoteur_finance(
        cost_total=costs.cost_total,
        land_price=0.0,
        revenue=revenue.revenue_ht,
        finance=finance,
    )
    admissible = (revenue.revenue_ht - costs.cost_total - commercialisation
                  - fin_noland.frais_financiers - target_margin)
    land_affordable = admissible >= finance.land_price_asking - 1e-6
    lines.append(Line("target margin", target_margin,
                      f"{finance.target_margin_pct} × revenue_HT"))
    lines.append(Line("charge foncière admissible", admissible,
                      "revenue_HT − cost_total − commercialisation − frais(land=0) − target_margin"))

    return Bilan(
        revenue_ht=revenue.revenue_ht,
        cost_total=costs.cost_total,
        commercialisation=round(commercialisation, 2),
        frais_financiers=round(frais, 2),
        land_price=round(finance.land_price_asking, 2),
        marge=round(marge, 2),
        marge_pct=round(marge_pct, 6),
        charge_fonciere_admissible=round(admissible, 2),
        land_affordable=land_affordable,
        lines=lines,
    )
