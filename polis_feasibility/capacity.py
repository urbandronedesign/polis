"""Regulatory buildable capacity — the architect core.

    footprint  = min(ces × terrain, footprint_after_setbacks)   [emprise_max overrides ces]
    n_levels   = niveaux_max  else  floor(hauteur_max / floor_to_floor)
    sdp_max    = footprint × n_levels × gabarit_factor           [capped by PLU sdp_max]
    green      feasible iff terrain − footprint − surface_parking ≥ pleine_terre × terrain

Only *confirmed* rules are read; a missing rule leaves that dimension undetermined
and is surfaced in `notes` rather than guessed.
"""

from __future__ import annotations

import math

from .models import Capacity, Line, Parcel, ParkingType, PluRules, Program


def compute_capacity(
    parcel: Parcel,
    plu: PluRules,
    program: Program,
    surface_parking_area_m2: float = 0.0,
) -> Capacity:
    lines: list[Line] = []
    notes: list[str] = []

    # --- footprint (emprise au sol) ---
    footprint_candidates: list[float] = []
    if plu.emprise_max_m2 is not None:
        footprint_candidates.append(plu.emprise_max_m2)
        lines.append(Line("emprise_max (PLU)", plu.emprise_max_m2,
                          "emprise_max_m2", "m2"))
    elif plu.ces is not None:
        ces_footprint = plu.ces * parcel.terrain_area_m2
        footprint_candidates.append(ces_footprint)
        lines.append(Line("footprint from CES", ces_footprint,
                          f"ces {plu.ces} × terrain {parcel.terrain_area_m2}", "m2"))
    else:
        notes.append("CES / emprise_max undetermined — footprint not bounded by PLU.")

    if parcel.footprint_after_setbacks_m2 is not None:
        footprint_candidates.append(parcel.footprint_after_setbacks_m2)
        lines.append(Line("footprint after setbacks", parcel.footprint_after_setbacks_m2,
                          "geometry (reculs/retraits)", "m2"))

    if footprint_candidates:
        footprint = min(footprint_candidates)
    else:
        # Nothing to bound it: fall back to the whole terrain, flagged.
        footprint = parcel.terrain_area_m2
        notes.append("No footprint constraint available — used full terrain (indicative).")
    lines.append(Line("footprint (binding)", footprint, "min(candidates)", "m2"))

    # --- number of levels ---
    if plu.niveaux_max is not None:
        n_levels = int(plu.niveaux_max)
        lines.append(Line("n_levels", n_levels, f"niveaux_max {plu.niveaux_max}", "levels"))
    elif plu.hauteur_max_m is not None:
        n_levels = int(math.floor(plu.hauteur_max_m / program.floor_to_floor_m))
        lines.append(Line("n_levels", n_levels,
                          f"floor(hauteur {plu.hauteur_max_m} / ftf {program.floor_to_floor_m})",
                          "levels"))
    else:
        n_levels = 0
        notes.append("Height / niveaux undetermined — cannot bound levels; sdp_max = 0.")

    # --- max surface de plancher ---
    sdp_max = footprint * n_levels * plu.gabarit_factor
    lines.append(Line("sdp_max (raw)", sdp_max,
                      f"footprint {footprint} × n_levels {n_levels} × gabarit {plu.gabarit_factor}",
                      "m2"))
    if plu.sdp_max_m2 is not None and plu.sdp_max_m2 < sdp_max:
        sdp_max = plu.sdp_max_m2
        lines.append(Line("sdp_max (PLU cap)", sdp_max, "capped by PLU sdp_max_m2", "m2"))

    # --- green space (pleine terre) ---
    green_required = plu.pleine_terre_pct * parcel.terrain_area_m2
    green_available = parcel.terrain_area_m2 - footprint - surface_parking_area_m2
    green_ok = green_available >= green_required - 1e-9
    lines.append(Line("green required", green_required,
                      f"pleine_terre {plu.pleine_terre_pct} × terrain {parcel.terrain_area_m2}",
                      "m2"))
    lines.append(Line("green available", green_available,
                      f"terrain − footprint − surface_parking {surface_parking_area_m2}", "m2"))
    if not green_ok:
        notes.append(
            f"Green-space shortfall: {green_available:.0f} m² available < "
            f"{green_required:.0f} m² required (consider sous-sol parking).")

    return Capacity(
        footprint_m2=round(footprint, 4),
        n_levels=n_levels,
        sdp_max_m2=round(sdp_max, 4),
        green_required_m2=round(green_required, 4),
        green_available_m2=round(green_available, 4),
        green_ok=green_ok,
        lines=lines,
        notes=notes,
    )


def parking_area(spaces: float, parking_type: ParkingType,
                 area_per_space_m2: float = 25.0) -> float:
    """Surface footprint of parking. Sous-sol consumes no green surface -> 0."""
    if parking_type is ParkingType.SOUS_SOL:
        return 0.0
    return spaces * area_per_space_m2
