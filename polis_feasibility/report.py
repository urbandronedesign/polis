"""Structured JSON + a human-readable text report of a FeasibilityResult.

The text report folds into the dossier's Brief-Review / Feasibility section; the
JSON carries all metrics + formula lines for the app to consume.
"""

from __future__ import annotations

import dataclasses
import json

from .models import FeasibilityResult, Line


def _default(o):
    if dataclasses.is_dataclass(o) and not isinstance(o, type):
        return dataclasses.asdict(o)
    if isinstance(o, Line):
        return o.as_dict()
    raise TypeError(f"not serialisable: {type(o)}")


def to_json(result: FeasibilityResult, indent: int = 2) -> str:
    return json.dumps(dataclasses.asdict(result), default=_default,
                      indent=indent, ensure_ascii=False)


def _eur(x: float) -> str:
    return f"€{x:,.0f}"


def to_text(result: FeasibilityResult) -> str:
    r = result
    out: list[str] = []
    out.append("=" * 66)
    out.append(f"  FEASIBILITY  —  {r.verdict.value}")
    out.append(f"  Binding constraint: {r.binding_constraint}")
    out.append("=" * 66)

    out.append("\nCAPACITY (regulatory)")
    out.append(f"  footprint          {r.capacity.footprint_m2:,.0f} m²")
    out.append(f"  levels             {r.capacity.n_levels}")
    out.append(f"  SdP max            {r.capacity.sdp_max_m2:,.0f} m²")
    out.append(f"  green req / avail  {r.capacity.green_required_m2:,.0f} / "
               f"{r.capacity.green_available_m2:,.0f} m²  "
               f"({'OK' if r.capacity.green_ok else 'SHORT'})")

    out.append("\nPROGRAM")
    out.append(f"  target SdP         {r.program.target_sdp_m2:,.0f} m²")
    out.append(f"  SHAB / sellable    {r.program.shab_m2:,.0f} / {r.program.sellable_m2:,.0f} m²")
    out.append(f"  logements          {r.program.n_logements:,.0f}")
    out.append(f"  parking spaces     {r.program.parking_spaces:,.0f}")
    out.append(f"  program fit        {r.program.program_fit:.3f}  "
               f"({'feasible' if r.program.program_fit <= 1 else 'OVER'})")

    out.append("\nCOSTS (€ HT, excl. land & finance)")
    out.append(f"  travaux            {_eur(r.costs.travaux)}")
    out.append(f"  fees               {_eur(r.costs.fees)}")
    out.append(f"  taxe aménagement   {_eur(r.costs.taxe_amenagement)}")
    out.append(f"  contingency        {_eur(r.costs.contingency)}")
    out.append(f"  cost_total         {_eur(r.costs.cost_total)}")

    if r.bilan:
        b = r.bilan
        out.append("\nBILAN PROMOTEUR (for-sale)")
        out.append(f"  revenue HT         {_eur(b.revenue_ht)}")
        out.append(f"  commercialisation  {_eur(b.commercialisation)}")
        out.append(f"  frais financiers   {_eur(b.frais_financiers)}")
        out.append(f"  land               {_eur(b.land_price)}")
        out.append(f"  MARGE              {_eur(b.marge)}  ({b.marge_pct*100:.2f}%)")
        out.append(f"  charge foncière adm {_eur(b.charge_fonciere_admissible)}  "
                   f"({'land affordable' if b.land_affordable else 'land too dear'})")

    if r.investment:
        i = r.investment
        out.append("\nINVESTMENT (DCF)")
        out.append(f"  NOI                {_eur(i.noi)}")
        out.append(f"  exit value         {_eur(i.exit_value)}")
        out.append(f"  total cost + land  {_eur(i.total_cost_incl_land)}")
        out.append(f"  yield on cost      {i.yield_on_cost*100:.2f}%")
        out.append(f"  IRR                {(i.irr*100 if i.irr is not None else float('nan')):.2f}%")
        out.append(f"  NPV                {_eur(i.npv)}")

    if r.notes:
        out.append("\nNOTES")
        for n in r.notes:
            out.append(f"  • {n}")

    out.append("\n(advisory decision-support — not legal advice; assumptions indicative)")
    return "\n".join(out)
