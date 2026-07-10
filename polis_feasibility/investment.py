"""Investment DCF — IRR/TRI, NPV, yield-on-cost, value creation.

Annual cashflow (simplified, year-granular):
    year 0        : −(land + cost_total)
    years 1..hold : +NOI
    year hold     : +exit_value  (on top of that year's NOI)

    IRR            = irr(cashflow)
    NPV            = npv(discount_rate, cashflow)
    yield_on_cost  = stabilized_NOI / (cost_total + land)
    value_creation = exit_value − (cost_total + land)
"""

from __future__ import annotations

from .finance import irr, npv
from .models import CostBreakdown, Finance, Investment, Line


def compute_investment(
    noi: float,
    exit_value: float,
    costs: CostBreakdown,
    finance: Finance,
    revenue_lines: list | None = None,
) -> Investment:
    lines: list[Line] = list(revenue_lines or [])
    total_cost = costs.cost_total + finance.land_price_asking
    hold = finance.hold_years

    cashflow = [-total_cost]
    for y in range(1, hold + 1):
        cashflow.append(noi)
    cashflow[-1] += exit_value

    irr_val = irr(cashflow)
    npv_val = npv(finance.discount_rate, cashflow)
    yield_on_cost = (noi / total_cost) if total_cost else 0.0
    value_creation = exit_value - total_cost

    lines.append(Line("total cost incl land", total_cost, "cost_total + land"))
    lines.append(Line("yield on cost", yield_on_cost, "NOI / (cost_total + land)", "ratio"))
    lines.append(Line("IRR", irr_val if irr_val is not None else float("nan"),
                      f"irr(cashflow over {hold} yr hold)", "ratio"))
    lines.append(Line("NPV", npv_val, f"npv(discount {finance.discount_rate})"))
    lines.append(Line("value creation", value_creation, "exit_value − total cost"))

    return Investment(
        noi=round(noi, 2),
        exit_value=round(exit_value, 2),
        total_cost_incl_land=round(total_cost, 2),
        yield_on_cost=round(yield_on_cost, 6),
        irr=(round(irr_val, 6) if irr_val is not None else None),
        npv=round(npv_val, 2),
        value_creation=round(value_creation, 2),
        cashflow=[round(c, 2) for c in cashflow],
        lines=lines,
    )
