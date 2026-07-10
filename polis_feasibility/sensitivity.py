"""1-way sensitivity (tornado) + break-evens.

Perturbs one driver at a time (±pct) and re-runs the assessment, recording the
swing in the headline economic metric (marge_pct for sale, IRR for investment).
Also solves simple break-evens: max affordable land and break-even sale price.
"""

from __future__ import annotations

import copy

from .feasibility import assess
from .models import ParkingType


def _headline(result) -> float:
    if result.bilan is not None:
        return result.bilan.marge_pct
    if result.investment is not None and result.investment.irr is not None:
        return result.investment.irr
    return 0.0


def tornado(parcel, plu, program, costs, market, finance,
            parking_type: ParkingType = ParkingType.SOUS_SOL,
            pct: float = 0.10, cap_rate_delta: float = 0.005) -> list:
    """Return a list of {driver, low, high, base} headline-metric swings."""
    base = _headline(assess(parcel, plu, program, costs, market, finance, parking_type))
    rows = []

    def run(mut) -> float:
        c = copy.deepcopy(costs)
        m = copy.deepcopy(market)
        f = copy.deepcopy(finance)
        mut(c, m, f)
        return _headline(assess(parcel, plu, program, c, m, f, parking_type))

    def scale_sale(m, k):
        for key in list(m.sale_price_per_m2_by_product):
            m.sale_price_per_m2_by_product[key] *= k

    def scale_cost(c, k):
        for key in list(c.cost_per_m2_by_product):
            c.cost_per_m2_by_product[key] *= k

    drivers = [
        ("sale_price", lambda c, m, f, k: scale_sale(m, k)),
        ("construction_cost", lambda c, m, f, k: scale_cost(c, k)),
        ("land_price", lambda c, m, f, k: setattr(f, "land_price_asking",
                                                  f.land_price_asking * k)),
    ]
    for name, mut in drivers:
        low = run(lambda c, m, f, mut=mut: mut(c, m, f, 1 - pct))
        high = run(lambda c, m, f, mut=mut: mut(c, m, f, 1 + pct))
        rows.append({"driver": name, "base": base, "low": low, "high": high,
                     "swing": abs(high - low)})

    # cap rate (investment only)
    if market.cap_rate:
        low = run(lambda c, m, f: setattr(m, "cap_rate", m.cap_rate + cap_rate_delta))
        high = run(lambda c, m, f: setattr(m, "cap_rate", m.cap_rate - cap_rate_delta))
        rows.append({"driver": "cap_rate", "base": base, "low": low, "high": high,
                     "swing": abs(high - low)})

    rows.sort(key=lambda r: r["swing"], reverse=True)
    return rows


def max_affordable_land(parcel, plu, program, costs, market, finance,
                        parking_type: ParkingType = ParkingType.SOUS_SOL) -> float:
    """The residual land value = maximum land at which the margin target holds."""
    r = assess(parcel, plu, program, costs, market, finance, parking_type)
    if r.bilan is not None:
        return r.bilan.charge_fonciere_admissible
    return float("nan")
