"""Revenue — for-sale (bilan) OR rental NOI + exit value (investment).

    for-sale:  revenue_TTC = Σ(sellable_p × price_p) + spaces × parking_price
               revenue_HT  = revenue_TTC / (1 + tva)
    rental:    NOI         = Σ(area_p × rent_p) − charges_non_récup
               exit_value  = stabilized_NOI / cap_rate
"""

from __future__ import annotations

from .models import (
    Line,
    Market,
    Program,
    ProgramResult,
    ProductType,
    RevenueResult,
)


def compute_sales_revenue(
    program: Program,
    program_result: ProgramResult,
    market: Market,
) -> RevenueResult:
    lines: list[Line] = []
    revenue_ttc = 0.0

    for p in program.products:
        price = market.sale_price_per_m2_by_product.get(p.product_type)
        if price is None:
            continue
        # sellable per product = SHAB + weighted annexes (same basis as program.py)
        shab = p.target_sdp_m2 * p.shab_efficiency
        units = (shab / p.avg_unit_shab_m2) if p.avg_unit_shab_m2 else 0.0
        sellable = shab + units * p.annexes_m2_per_unit * p.annexes_value_weight
        amt = sellable * price
        revenue_ttc += amt
        lines.append(Line(f"sales [{p.product_type.value}]", amt,
                          f"sellable {sellable} × {price} €/m² TTC", "EUR"))

    parking_rev = program_result.parking_spaces * market.parking_sale_price
    if parking_rev:
        revenue_ttc += parking_rev
        lines.append(Line("parking sales", parking_rev,
                          f"{program_result.parking_spaces:g} × {market.parking_sale_price} €"))

    revenue_ht = revenue_ttc / (1.0 + market.tva_rate)
    lines.append(Line("revenue_TTC", revenue_ttc, "Σ sales"))
    lines.append(Line("revenue_HT", revenue_ht,
                      f"revenue_TTC / (1 + tva {market.tva_rate})"))

    return RevenueResult(
        revenue_ttc=round(revenue_ttc, 2),
        revenue_ht=round(revenue_ht, 2),
        lines=lines,
    )


def compute_rental_noi(
    program: Program,
    market: Market,
) -> tuple[float, float, list]:
    """Return (annual_NOI, exit_value, lines) for an investment product."""
    lines: list[Line] = []
    gross = 0.0
    for p in program.products:
        rent = market.rent_per_m2_yr_by_product.get(p.product_type)
        if rent is None:
            continue
        # rent charged on usable area (approx SHAB / SdP-derived usable)
        area = p.target_sdp_m2 * p.shab_efficiency
        amt = area * rent
        gross += amt
        lines.append(Line(f"rent [{p.product_type.value}]", amt,
                          f"area {area} × {rent} €/m²/yr"))
    noi = gross - market.charges_non_recup
    lines.append(Line("NOI", noi, f"gross {gross} − charges {market.charges_non_recup}"))

    exit_value = 0.0
    if market.cap_rate:
        exit_value = noi / market.cap_rate
        lines.append(Line("exit_value", exit_value, f"NOI {noi} / cap_rate {market.cap_rate}"))
    return round(noi, 2), round(exit_value, 2), lines
