# polis_feasibility

Deterministic, **pure-Python (stdlib only)** French real-estate feasibility engine.
Turns a parcel + user-confirmed PLU rules + a program brief + cost/market/finance
assumptions into **regulatory capacity** and **economic feasibility** (promoteur
*bilan* / residual land value, and investment DCF/IRR), ending in a
**GO / MARGINAL / NO-GO** verdict that always names the single **binding constraint**.

It is the quantitative core behind Milestone D of Polis. It runs standalone (CLI on
a JSON/YAML config) and is importable by the TypeScript app via that CLI/JSON.

## Why no pydantic / numpy-financial / pandas?

The spec named them, but the non-negotiable requirement is *self-contained and
testable — a hand-worked bilan reproduces to the euro*. This package therefore has
**zero mandatory third-party dependencies**: dataclasses for typed/validated I/O,
a hand-rolled bisection IRR + NPV, plain lists for the monthly cashflow. Clone it and
run `python -m unittest` with nothing installed. PyYAML (YAML configs) and matplotlib
(tornado plot) are *optional* extras only.

## Run

```bash
# from the repo root
python -m polis_feasibility.cli polis_feasibility/examples/tilleuls.json          # text report
python -m polis_feasibility.cli polis_feasibility/examples/tilleuls.json --json   # structured JSON
python -m unittest discover -s polis_feasibility/tests -t .                        # 30 tests
```

## Modules (one responsibility each)

| module          | responsibility |
|-----------------|----------------|
| `models.py`     | typed inputs + result containers; every result carries audited formula `Line`s |
| `defaults_fr.py`| French default assumptions + taxe d'aménagement valeurs forfaitaires |
| `capacity.py`   | regulatory buildable capacity (footprint, levels, SdP max, green space) |
| `program.py`    | SdP↔SHAB↔sellable, unit mix, parking demand, program-fit ratio |
| `costs.py`      | travaux + fees + taxe d'aménagement + contingency (€ HT) |
| `revenue.py`    | for-sale revenue (HT from TTC) OR rental NOI + exit value |
| `finance.py`    | monthly cashflow → frais financiers; pure-Python NPV / IRR |
| `bilan.py`      | promoteur margin **and** residual land value (compte à rebours) |
| `investment.py` | DCF → IRR/TRI, NPV, yield-on-cost, value creation |
| `feasibility.py`| orchestrator: regulatory gate + economic gate → verdict + binding constraint |
| `sensitivity.py`| 1-way tornado + break-evens (max affordable land) |
| `report.py`     | JSON + human-readable feasibility report |
| `cli.py`        | run on a JSON/YAML config; also importable |

## The legal-trust contract

Only **user-confirmed** PLU rules enter the math. A rule left `None` is *undetermined*
and is **excluded, never guessed** — surfaced in `notes` (e.g. undetermined height ⇒
`sdp_max = 0`, not a fabricated envelope). Assumptions (costs/market/finance) are
clearly labelled *indicative* and separated from authoritative PLU facts. Every output
carries `advisory decision-support — not legal advice`.

## The golden case

`tests/test_golden_bilan.py` documents a fully hand-worked promoteur bilan
("Résidence Les Tilleuls") and asserts the engine matches **every** intermediate to
the euro — capacity → program → costs → revenue → bilan → residual land value →
verdict (GO, binding = thin 10.01 % margin). This is the guarantee the spec demands.
