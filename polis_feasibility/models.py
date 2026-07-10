"""Typed, validated I/O models + result containers (stdlib dataclasses).

We deliberately avoid pydantic to keep the engine dependency-free (self-contained
and testable with nothing but `python`). Validation happens in `__post_init__`;
`Line` records an audited formula so every number can explain itself.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Optional


def eur(x: float) -> float:
    """Round a monetary value to the cent. Results reproduce 'to the euro'."""
    return round(float(x), 2)


class ProductType(str, Enum):
    RESIDENTIAL_SALE = "residential_sale"
    RESIDENTIAL_RENT = "residential_rent"
    OFFICE = "office"
    RETAIL = "retail"


class ParkingType(str, Enum):
    SURFACE = "surface"      # consumes green space, cheap
    SOUS_SOL = "sous_sol"    # underground: no green-space cost, expensive


class Verdict(str, Enum):
    GO = "GO"
    MARGINAL = "MARGINAL"
    NO_GO = "NO_GO"


@dataclass(frozen=True)
class Line:
    """One audited line of a calculation: label, value, and the formula used."""
    label: str
    value: float
    formula: str = ""
    unit: str = "EUR"

    def as_dict(self) -> dict:
        return {
            "label": self.label,
            "value": self.value,
            "formula": self.formula,
            "unit": self.unit,
        }


# --------------------------------------------------------------------------- #
# Inputs
# --------------------------------------------------------------------------- #

@dataclass
class Parcel:
    terrain_area_m2: float
    frontage_m: float = 0.0
    existing_building_m2: float = 0.0          # demolition driver
    footprint_after_setbacks_m2: Optional[float] = None  # if geometry known
    slope_pct: float = 0.0
    provenance: dict = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.terrain_area_m2 <= 0:
            raise ValueError("terrain_area_m2 must be > 0")
        if self.existing_building_m2 < 0:
            raise ValueError("existing_building_m2 must be >= 0")


@dataclass
class PluRules:
    """Only *user-confirmed* rules. `None` means 'undetermined' -> excluded."""
    ces: Optional[float] = None                 # coefficient d'emprise au sol
    emprise_max_m2: Optional[float] = None       # overrides ces if set
    hauteur_max_m: Optional[float] = None
    niveaux_max: Optional[int] = None            # R+n -> n+1 levels; wins over hauteur
    gabarit_factor: float = 1.0                  # attic / upper-setback yield factor
    sdp_max_m2: Optional[float] = None           # explicit density cap
    pleine_terre_pct: float = 0.0                # green space fraction of terrain
    stationnement_per_logement: Optional[float] = None
    stationnement_per_100m2_sdp: Optional[float] = None
    destinations_autorisees: Optional[list] = None  # list[ProductType] or None=any
    provenance: dict = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.ces is not None and not (0 < self.ces <= 1.0):
            raise ValueError("ces must be in (0, 1]")
        if self.gabarit_factor <= 0:
            raise ValueError("gabarit_factor must be > 0")
        if not (0 <= self.pleine_terre_pct <= 1.0):
            raise ValueError("pleine_terre_pct must be in [0, 1]")

    def allows(self, product: ProductType) -> bool:
        if not self.destinations_autorisees:
            return True
        return product in self.destinations_autorisees


@dataclass
class ProductProgram:
    product_type: ProductType
    target_sdp_m2: float
    avg_unit_shab_m2: Optional[float] = None     # for logement count
    shab_efficiency: float = 0.90                # SHAB / SdP
    annexes_m2_per_unit: float = 0.0             # balconies/cellars per logement
    annexes_value_weight: float = 0.5           # €/m2 weight vs main sellable

    def __post_init__(self) -> None:
        if self.target_sdp_m2 < 0:
            raise ValueError("target_sdp_m2 must be >= 0")
        if not (0 < self.shab_efficiency <= 1.0):
            raise ValueError("shab_efficiency must be in (0, 1]")


@dataclass
class Program:
    products: list                               # list[ProductProgram]
    floor_to_floor_m: float = 3.0

    def __post_init__(self) -> None:
        if not self.products:
            raise ValueError("program needs at least one product")
        if self.floor_to_floor_m <= 0:
            raise ValueError("floor_to_floor_m must be > 0")

    @property
    def target_sdp_m2(self) -> float:
        return sum(p.target_sdp_m2 for p in self.products)


@dataclass
class Costs:
    cost_per_m2_by_product: dict                 # {ProductType: €/m2 SdP}
    parking_cost_surface: float = 8_000.0
    parking_cost_sous_sol: float = 25_000.0
    vrd_cost: float = 0.0                         # lump € (voirie & réseaux divers)
    demolition_cost_per_m2: float = 0.0
    moe_pct: float = 0.12                         # maîtrise d'oeuvre (archi + BET)
    bureau_controle_pct: float = 0.01
    assurance_do_pct: float = 0.015              # dommage-ouvrage
    autres_fees_pct: float = 0.005               # géomètre + misc
    contingency_pct: float = 0.05                # aléas, on travaux + fees
    # taxe d'aménagement (annual valeurs forfaitaires live in defaults_fr)
    ta_valeur_forfaitaire_m2: float = 0.0
    ta_taux_commune: float = 0.0
    ta_taux_departement: float = 0.0
    ta_forfait_parking: float = 0.0             # € per stationnement place

    def __post_init__(self) -> None:
        for k, v in self.cost_per_m2_by_product.items():
            if v < 0:
                raise ValueError(f"cost_per_m2 for {k} must be >= 0")

    @property
    def fee_pct_total(self) -> float:
        return (self.moe_pct + self.bureau_controle_pct
                + self.assurance_do_pct + self.autres_fees_pct)


@dataclass
class Market:
    sale_price_per_m2_by_product: dict = field(default_factory=dict)   # €/m2 TTC sellable
    parking_sale_price: float = 0.0                                     # €/space TTC
    rent_per_m2_yr_by_product: dict = field(default_factory=dict)       # €/m2/yr
    charges_non_recup: float = 0.0                                      # € / yr
    cap_rate: Optional[float] = None                                    # taux de rendement
    tva_rate: float = 0.20
    provenance: dict = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not (0 <= self.tva_rate < 1.0):
            raise ValueError("tva_rate must be in [0, 1)")


@dataclass
class Finance:
    land_price_asking: float = 0.0
    equity_ratio: float = 0.0                    # informative; debt_ratio drives interest
    debt_ratio: float = 1.0
    interest_rate: float = 0.06                  # annual
    duration_months: int = 24
    construction_curve: Optional[list] = None    # weights per month, len=duration
    revenue_curve: Optional[list] = None          # weights per month, len=duration
    commercialisation_pct: float = 0.04          # of revenue TTC
    target_margin_pct: float = 0.10              # promoteur, of revenue HT
    hurdle_irr: float = 0.12                      # annual, investment gate
    discount_rate: float = 0.08                  # annual, NPV
    required_yield_on_cost: float = 0.06
    hold_years: int = 10                          # investment hold

    def __post_init__(self) -> None:
        if self.duration_months <= 0:
            raise ValueError("duration_months must be > 0")
        if not (0 <= self.debt_ratio <= 1.0):
            raise ValueError("debt_ratio must be in [0, 1]")


# --------------------------------------------------------------------------- #
# Results
# --------------------------------------------------------------------------- #

@dataclass
class Capacity:
    footprint_m2: float
    n_levels: int
    sdp_max_m2: float
    green_required_m2: float
    green_available_m2: float
    green_ok: bool
    lines: list = field(default_factory=list)    # list[Line]
    notes: list = field(default_factory=list)


@dataclass
class ProgramResult:
    target_sdp_m2: float
    shab_m2: float
    sellable_m2: float
    n_logements: float
    parking_spaces: float
    program_fit: float                           # target_sdp / sdp_max
    lines: list = field(default_factory=list)
    notes: list = field(default_factory=list)


@dataclass
class CostBreakdown:
    travaux: float
    fees: float
    taxe_amenagement: float
    contingency: float
    cost_total: float                            # excl land & finance
    lines: list = field(default_factory=list)


@dataclass
class RevenueResult:
    revenue_ttc: float
    revenue_ht: float
    lines: list = field(default_factory=list)


@dataclass
class FinanceResult:
    frais_financiers: float
    peak_debt: float
    monthly_balance: list = field(default_factory=list)
    lines: list = field(default_factory=list)


@dataclass
class Bilan:
    revenue_ht: float
    cost_total: float
    commercialisation: float
    frais_financiers: float
    land_price: float
    marge: float
    marge_pct: float
    charge_fonciere_admissible: float            # residual land value (compte à rebours)
    land_affordable: bool
    lines: list = field(default_factory=list)


@dataclass
class Investment:
    noi: float
    exit_value: float
    total_cost_incl_land: float
    yield_on_cost: float
    irr: Optional[float]
    npv: float
    value_creation: float
    cashflow: list = field(default_factory=list)
    lines: list = field(default_factory=list)


@dataclass
class FeasibilityResult:
    verdict: Verdict
    binding_constraint: str
    regulatory_ok: bool
    economic_ok: bool
    capacity: Capacity
    program: ProgramResult
    costs: CostBreakdown
    revenue: RevenueResult
    finance: FinanceResult
    bilan: Optional[Bilan] = None
    investment: Optional[Investment] = None
    gaps: list = field(default_factory=list)     # failing gates, ordered by slack
    notes: list = field(default_factory=list)
