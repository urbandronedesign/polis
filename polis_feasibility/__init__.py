"""polis_feasibility — deterministic French real-estate feasibility engine.

Pure-Python (stdlib only). Turns a parcel + user-confirmed PLU rules + a program
brief + cost/market/finance assumptions into regulatory capacity and economic
feasibility (promoteur *bilan* / residual land value, and investment DCF/IRR),
ending in a GO / MARGINAL / NO-GO verdict with the single binding constraint.

Design contract:
  * Money is € HT internally; TVA is handled explicitly (see revenue.py).
  * Only user-confirmed PLU rules enter the math; `undetermined` is excluded,
    never guessed (the legal-trust contract lives in the TypeScript app).
  * Every result carries its formula lines + inputs for auditability.
  * Deterministic: no randomness in the core (Monte Carlo is opt-in, seeded).
"""

from .models import (  # noqa: F401
    ProductType,
    ParkingType,
    Verdict,
    Parcel,
    PluRules,
    ProductProgram,
    Program,
    Costs,
    Market,
    Finance,
    Capacity,
    ProgramResult,
    CostBreakdown,
    RevenueResult,
    FinanceResult,
    Bilan,
    Investment,
    FeasibilityResult,
)
from .feasibility import assess  # noqa: F401

__version__ = "0.1.0"
