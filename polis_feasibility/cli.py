"""CLI: run the feasibility engine on a JSON (or YAML if PyYAML present) config.

    python -m polis_feasibility.cli config.json [--json]

Also importable: `from polis_feasibility.cli import load_config, run`.
"""

from __future__ import annotations

import argparse
import json
import sys

from .feasibility import assess
from .models import (
    Costs,
    Finance,
    Market,
    Parcel,
    ParkingType,
    PluRules,
    Program,
    ProductProgram,
    ProductType,
)
from .report import to_json, to_text


def _pt(s):
    return ProductType(s)


def _pt_dict(d):
    return {_pt(k): v for k, v in (d or {}).items()}


def load_config(cfg: dict):
    """Build the model objects from a plain dict (JSON/YAML-decoded)."""
    p = cfg.get("parcel", {})
    parcel = Parcel(**p)

    plu_raw = dict(cfg.get("plu", {}))
    if plu_raw.get("destinations_autorisees"):
        plu_raw["destinations_autorisees"] = [_pt(x) for x in plu_raw["destinations_autorisees"]]
    plu = PluRules(**plu_raw)

    prog_raw = dict(cfg.get("program", {}))
    products = [ProductProgram(product_type=_pt(pp.pop("product_type")), **pp)
                for pp in prog_raw.pop("products", [])]
    program = Program(products=products, **prog_raw)

    costs_raw = dict(cfg.get("costs", {}))
    costs_raw["cost_per_m2_by_product"] = _pt_dict(costs_raw.get("cost_per_m2_by_product"))
    costs = Costs(**costs_raw)

    market_raw = dict(cfg.get("market", {}))
    market_raw["sale_price_per_m2_by_product"] = _pt_dict(
        market_raw.get("sale_price_per_m2_by_product"))
    market_raw["rent_per_m2_yr_by_product"] = _pt_dict(
        market_raw.get("rent_per_m2_yr_by_product"))
    market = Market(**market_raw)

    finance = Finance(**cfg.get("finance", {}))
    parking_type = ParkingType(cfg.get("parking_type", "sous_sol"))
    mode = cfg.get("mode")
    return parcel, plu, program, costs, market, finance, parking_type, mode


def run(cfg: dict):
    parcel, plu, program, costs, market, finance, parking_type, mode = load_config(cfg)
    return assess(parcel, plu, program, costs, market, finance, parking_type, mode)


def _load_file(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as fh:
        text = fh.read()
    if path.endswith((".yaml", ".yml")):
        try:
            import yaml  # optional
        except ImportError:
            print("PyYAML not installed; give a .json config instead.", file=sys.stderr)
            raise
        return yaml.safe_load(text)
    return json.loads(text)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Polis feasibility engine")
    ap.add_argument("config", help="path to JSON/YAML config")
    ap.add_argument("--json", action="store_true", help="emit JSON instead of text")
    args = ap.parse_args(argv)

    result = run(_load_file(args.config))
    print(to_json(result) if args.json else to_text(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
