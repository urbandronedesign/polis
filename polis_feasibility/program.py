"""Program areas, unit mix, sellable area, parking demand, program-fit ratio.

    SHAB      = SdP × shab_efficiency (~0.90)
    sellable  = SHAB + annexes × annexes_value_weight   (balconies/cellars discounted)
    n_logements = SHAB / avg_unit_shab                    (residential products)
    parking   = per_logement × n_logements  OR  per_100m2_sdp × SdP/100
    program_fit = target_SdP / sdp_max                    (regulatory-feasible iff ≤ 1)
"""

from __future__ import annotations

from .models import Line, PluRules, Program, ProgramResult, ProductType


_RESIDENTIAL = {ProductType.RESIDENTIAL_SALE, ProductType.RESIDENTIAL_RENT}


def compute_program(program: Program, plu: PluRules, sdp_max_m2: float) -> ProgramResult:
    lines: list[Line] = []
    notes: list[str] = []

    shab_total = 0.0
    sellable_total = 0.0
    n_logements = 0.0

    for p in program.products:
        shab = p.target_sdp_m2 * p.shab_efficiency
        annexes = 0.0
        units = 0.0
        if p.product_type in _RESIDENTIAL and p.avg_unit_shab_m2:
            units = shab / p.avg_unit_shab_m2
            annexes = units * p.annexes_m2_per_unit
            n_logements += units
        sellable = shab + annexes * p.annexes_value_weight
        shab_total += shab
        sellable_total += sellable
        lines.append(Line(f"SHAB [{p.product_type.value}]", shab,
                          f"SdP {p.target_sdp_m2} × eff {p.shab_efficiency}", "m2"))
        if units:
            lines.append(Line(f"logements [{p.product_type.value}]", units,
                              f"SHAB {shab} / avg_unit {p.avg_unit_shab_m2}", "units"))
        lines.append(Line(f"sellable [{p.product_type.value}]", sellable,
                          f"SHAB {shab} + annexes {annexes} × {p.annexes_value_weight}", "m2"))

    target_sdp = program.target_sdp_m2

    # --- parking demand ---
    spaces = 0.0
    if plu.stationnement_per_logement is not None and n_logements:
        spaces = plu.stationnement_per_logement * n_logements
        lines.append(Line("parking spaces", spaces,
                          f"{plu.stationnement_per_logement} × logements {n_logements:g}",
                          "spaces"))
    elif plu.stationnement_per_100m2_sdp is not None:
        spaces = plu.stationnement_per_100m2_sdp * target_sdp / 100.0
        lines.append(Line("parking spaces", spaces,
                          f"{plu.stationnement_per_100m2_sdp} × SdP {target_sdp}/100",
                          "spaces"))
    else:
        notes.append("Stationnement rule undetermined — parking demand not computed.")

    program_fit = (target_sdp / sdp_max_m2) if sdp_max_m2 > 0 else float("inf")
    lines.append(Line("program_fit", program_fit,
                      f"target_SdP {target_sdp} / sdp_max {sdp_max_m2}", "ratio"))

    return ProgramResult(
        target_sdp_m2=round(target_sdp, 4),
        shab_m2=round(shab_total, 4),
        sellable_m2=round(sellable_total, 4),
        n_logements=round(n_logements, 4),
        parking_spaces=round(spaces, 4),
        program_fit=round(program_fit, 6),
        lines=lines,
        notes=notes,
    )
