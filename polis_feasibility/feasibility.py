"""Orchestrator: regulatory gate + economic gate → verdict + binding constraint.

Verdict:
  * Any regulatory gate fails                 → NO_GO
  * Regulatory OK, economic OK                 → GO
  * Regulatory OK, economic just misses (band) → MARGINAL
  * Regulatory OK, economic clearly misses      → NO_GO

The binding constraint is the single tightest gate (least slack), always named
with its gap. Slack is normalised so gates are comparable.
"""

from __future__ import annotations

from .bilan import compute_bilan
from .capacity import compute_capacity, parking_area
from .costs import compute_costs
from .defaults_fr import PARKING_AREA_PER_SPACE_M2
from .investment import compute_investment
from .models import (
    Costs,
    Finance,
    Market,
    Parcel,
    ParkingType,
    PluRules,
    Program,
    ProductType,
    FeasibilityResult,
    Verdict,
)
from .program import compute_program
from .revenue import compute_rental_noi, compute_sales_revenue


_SALE_PRODUCTS = {ProductType.RESIDENTIAL_SALE}


def _infer_mode(program: Program) -> str:
    return "sale" if program.products[0].product_type in _SALE_PRODUCTS else "investment"


def assess(
    parcel: Parcel,
    plu: PluRules,
    program: Program,
    costs: Costs,
    market: Market,
    finance: Finance,
    parking_type: ParkingType = ParkingType.SOUS_SOL,
    mode: str | None = None,
    marginal_band: float = 0.02,
) -> FeasibilityResult:
    mode = mode or _infer_mode(program)

    # 1. capacity (sdp_max is independent of parking), then program, then green check
    cap0 = compute_capacity(parcel, plu, program, surface_parking_area_m2=0.0)
    prog = compute_program(program, plu, cap0.sdp_max_m2)
    surf_area = parking_area(prog.parking_spaces, parking_type, PARKING_AREA_PER_SPACE_M2)
    capacity = compute_capacity(parcel, plu, program, surface_parking_area_m2=surf_area)

    # 2. costs + revenue
    cost = compute_costs(program, prog, costs, parcel, parking_type)

    constraints: list[dict] = []
    notes: list[str] = list(capacity.notes) + list(prog.notes)

    # --- regulatory gate ---
    constraints.append({
        "name": "program_fit",
        "ok": prog.program_fit <= 1.0 + 1e-9,
        "slack": 1.0 - prog.program_fit,
        "msg": (f"envelope caps SdP at {capacity.sdp_max_m2:.0f} m² vs "
                f"{prog.target_sdp_m2:.0f} m² asked (fit {prog.program_fit:.2f})"),
        "kind": "regulatory",
    })
    green_slack = ((capacity.green_available_m2 - capacity.green_required_m2)
                   / capacity.green_required_m2) if capacity.green_required_m2 else 1.0
    constraints.append({
        "name": "pleine_terre",
        "ok": capacity.green_ok,
        "slack": green_slack,
        "msg": (f"green {capacity.green_available_m2:.0f} m² vs "
                f"{capacity.green_required_m2:.0f} m² required"),
        "kind": "regulatory",
    })
    use_ok = all(plu.allows(p.product_type) for p in program.products)
    constraints.append({
        # passing boolean gate has no meaningful slack -> +inf so it never sorts
        # ahead of a genuinely thin quantitative constraint as "binding".
        "name": "destination",
        "ok": use_ok,
        "slack": float("inf") if use_ok else -1.0,
        "msg": "use allowed" if use_ok else "a program use is not in destinations_autorisées",
        "kind": "regulatory",
    })

    regulatory_ok = all(c["ok"] for c in constraints if c["kind"] == "regulatory")

    # --- economic gate ---
    bilan = None
    investment = None
    fin_result = None
    revenue_result = None
    if mode == "sale":
        revenue = compute_sales_revenue(program, prog, market)
        revenue_result = revenue
        bilan = compute_bilan(revenue, cost, finance)
        # finance detail for reporting (margin mode)
        from .finance import compute_promoteur_finance
        fin_result = compute_promoteur_finance(
            cost.cost_total, finance.land_price_asking, revenue.revenue_ht, finance)
        margin_slack = (bilan.marge_pct - finance.target_margin_pct) / finance.target_margin_pct \
            if finance.target_margin_pct else 0.0
        constraints.append({
            "name": "marge",
            "ok": bilan.marge_pct >= finance.target_margin_pct - 1e-9,
            "slack": margin_slack,
            "msg": (f"marge {bilan.marge_pct*100:.2f}% vs {finance.target_margin_pct*100:.1f}% "
                    f"target"),
            "kind": "economic",
        })
        land_slack = ((bilan.charge_fonciere_admissible - finance.land_price_asking)
                      / finance.land_price_asking) if finance.land_price_asking else 1.0
        constraints.append({
            "name": "charge_fonciere",
            "ok": bilan.land_affordable,
            "slack": land_slack,
            "msg": (f"land admissible €{bilan.charge_fonciere_admissible:,.0f} vs "
                    f"asking €{finance.land_price_asking:,.0f}"),
            "kind": "economic",
        })
    else:
        noi, exit_value, rlines = compute_rental_noi(program, market)
        investment = compute_investment(noi, exit_value, cost, finance, rlines)
        from .finance import compute_promoteur_finance
        fin_result = compute_promoteur_finance(
            cost.cost_total, finance.land_price_asking, exit_value, finance)
        irr_val = investment.irr if investment.irr is not None else -1.0
        irr_slack = (irr_val - finance.hurdle_irr) / finance.hurdle_irr if finance.hurdle_irr else 0.0
        constraints.append({
            "name": "irr",
            "ok": investment.irr is not None and investment.irr >= finance.hurdle_irr - 1e-9,
            "slack": irr_slack,
            "msg": (f"IRR {irr_val*100:.2f}% vs hurdle {finance.hurdle_irr*100:.1f}%"),
            "kind": "economic",
        })
        yoc_slack = ((investment.yield_on_cost - finance.required_yield_on_cost)
                     / finance.required_yield_on_cost) if finance.required_yield_on_cost else 0.0
        constraints.append({
            "name": "yield_on_cost",
            "ok": investment.yield_on_cost >= finance.required_yield_on_cost - 1e-9,
            "slack": yoc_slack,
            "msg": (f"yield-on-cost {investment.yield_on_cost*100:.2f}% vs required "
                    f"{finance.required_yield_on_cost*100:.1f}%"),
            "kind": "economic",
        })

    economic_ok = all(c["ok"] for c in constraints if c["kind"] == "economic")

    # --- verdict + binding constraint ---
    gaps = sorted(constraints, key=lambda c: c["slack"])
    binding = gaps[0]
    if not regulatory_ok:
        reg_fails = [c for c in gaps if c["kind"] == "regulatory" and not c["ok"]]
        binding = reg_fails[0]
        verdict = Verdict.NO_GO
    elif economic_ok:
        verdict = Verdict.GO
    else:
        econ_fails = [c for c in gaps if c["kind"] == "economic" and not c["ok"]]
        binding = econ_fails[0]
        # within the marginal band on a normalised slack -> MARGINAL, else NO_GO
        verdict = Verdict.MARGINAL if binding["slack"] >= -marginal_band else Verdict.NO_GO

    failing = [c for c in gaps if not c["ok"]]

    return FeasibilityResult(
        verdict=verdict,
        binding_constraint=f"{binding['name']}: {binding['msg']}",
        regulatory_ok=regulatory_ok,
        economic_ok=economic_ok,
        capacity=capacity,
        program=prog,
        costs=cost,
        revenue=revenue_result or _empty_revenue(),
        finance=fin_result,
        bilan=bilan,
        investment=investment,
        gaps=[{k: c[k] for k in ("name", "ok", "msg", "slack")} for c in failing],
        notes=notes,
    )


def _empty_revenue():
    from .models import RevenueResult
    return RevenueResult(revenue_ttc=0.0, revenue_ht=0.0, lines=[])
