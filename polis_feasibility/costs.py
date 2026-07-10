"""Construction + parking + VRD + fees + taxe d'aménagement + contingency.

    travaux      = Σ(area_p × cost_per_m2_p) + spaces × parking_cost + vrd + demolition
    fees         = travaux × Σ(fee_pct)
    taxe_amgt    = SdP_taxable × valeur_forfaitaire × (taux_commune + taux_dpt)
                   + spaces × forfait_parking × (taux_commune + taux_dpt)
    contingency  = (travaux + fees) × aléas
    cost_total   = travaux + fees + taxe_amgt + contingency        (land & finance separate)
"""

from __future__ import annotations

from .models import (
    CostBreakdown,
    Costs,
    Line,
    Parcel,
    ParkingType,
    Program,
    ProgramResult,
)


def compute_costs(
    program: Program,
    program_result: ProgramResult,
    costs: Costs,
    parcel: Parcel,
    parking_type: ParkingType,
) -> CostBreakdown:
    lines: list[Line] = []

    # --- travaux: building by product ---
    travaux = 0.0
    for p in program.products:
        rate = costs.cost_per_m2_by_product.get(p.product_type)
        if rate is None:
            raise ValueError(f"no cost_per_m2 for product {p.product_type}")
        amt = p.target_sdp_m2 * rate
        travaux += amt
        lines.append(Line(f"travaux [{p.product_type.value}]", amt,
                          f"SdP {p.target_sdp_m2} × {rate} €/m²"))

    # --- parking ---
    spaces = program_result.parking_spaces
    unit = (costs.parking_cost_sous_sol if parking_type is ParkingType.SOUS_SOL
            else costs.parking_cost_surface)
    parking = spaces * unit
    travaux += parking
    lines.append(Line(f"parking ({parking_type.value})", parking,
                      f"{spaces:g} spaces × {unit} €"))

    # --- VRD + demolition ---
    if costs.vrd_cost:
        travaux += costs.vrd_cost
        lines.append(Line("VRD", costs.vrd_cost, "lump"))
    demolition = parcel.existing_building_m2 * costs.demolition_cost_per_m2
    if demolition:
        travaux += demolition
        lines.append(Line("demolition", demolition,
                          f"{parcel.existing_building_m2} m² × {costs.demolition_cost_per_m2} €/m²"))

    lines.append(Line("travaux total", travaux, "Σ travaux"))

    # --- fees ---
    fees = travaux * costs.fee_pct_total
    lines.append(Line("fees", fees,
                      f"travaux {travaux} × {costs.fee_pct_total:.4g} "
                      f"(moe {costs.moe_pct} + ct {costs.bureau_controle_pct} + "
                      f"do {costs.assurance_do_pct} + autres {costs.autres_fees_pct})"))

    # --- taxe d'aménagement ---
    sdp_taxable = program_result.target_sdp_m2
    ta_rate = costs.ta_taux_commune + costs.ta_taux_departement
    ta_building = sdp_taxable * costs.ta_valeur_forfaitaire_m2 * ta_rate
    ta_parking = spaces * costs.ta_forfait_parking * ta_rate
    taxe = ta_building + ta_parking
    lines.append(Line("taxe aménagement (bâti)", ta_building,
                      f"SdP {sdp_taxable} × {costs.ta_valeur_forfaitaire_m2} × {ta_rate:.4g}"))
    if ta_parking:
        lines.append(Line("taxe aménagement (parking)", ta_parking,
                          f"{spaces:g} × {costs.ta_forfait_parking} × {ta_rate:.4g}"))

    # --- contingency (aléas) ---
    contingency = (travaux + fees) * costs.contingency_pct
    lines.append(Line("contingency (aléas)", contingency,
                      f"(travaux {travaux} + fees {fees}) × {costs.contingency_pct}"))

    cost_total = travaux + fees + taxe + contingency
    lines.append(Line("cost_total", cost_total,
                      "travaux + fees + taxe + contingency (excl. land & finance)"))

    return CostBreakdown(
        travaux=round(travaux, 2),
        fees=round(fees, 2),
        taxe_amenagement=round(taxe, 2),
        contingency=round(contingency, 2),
        cost_total=round(cost_total, 2),
        lines=lines,
    )
