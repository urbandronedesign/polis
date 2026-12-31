# Polis — Internal Studio Tool: Automated Site + PLU Dossier (France)

> **Update, 27 December 2026:** Polis is for a **design school**, not commercial work. Where this plan says
> "studio" or "client", read "class" and "project brief". Capacity and GO / NO-GO stay hidden.

## What remains (28 December 2026)

The only list of open work. Older plans are in [`design/archive/`](./design/archive/README.md). Milestones A to D below are built.

**Decided, in this order** ([details](./design/plan-2026-12-28.md))
1. Import of a whole Rhino project. Waits for one or two real student files.

**Planned, each to be confirmed before it starts**
- PLU: several values for one rule; Nantes « À vérifier » boxes folded; the check of the written conclusion; fewer right sentences withheld by the assistant (20 to 25 %, target 5 %).
- Project: Garder / Surélever / Démolir; A1 sheets; teacher's review page; Calque ([interface plan](./design/ui-rework-plan.md)).
- Library: Bibliothèque and Sources pages; backup restored on another PC; one request per map square; two PCs on one project ([data plan](./design/data-and-assets-plan.md)).
- Model: vertices, edges and faces edited as in Blender ([shape editing plan](./design/shape-editing-plan.md); steps 1 to 6 are built, still as a trial); cutting file, then 3D-print file.
- Formal studies: several proposals on one wall, then compared and chosen ([plan](./design/formal-studies-plan.md); steps 1 to 3 are built. **To do: a trial with two groups of students**; then steps 4 and 5).
- Ground that adapts live to the building: platform, banks, retaining walls, cut and fill ([adaptive ground plan](./design/adaptive-ground-plan.md); step 1 is built as a trial and read by the plan, the sun and the analyses; left to try on the real table). Then: earthworks held to French construction rules ([earthworks rules plan](./design/earthworks-rules-plan.md); step 1 is built: soil, limits, check list with sources). Then: Polis proposes solutions ([intelligent terracing plan](./design/smart-terracing-plan.md); steps A to C are built: levels to compare, banks in steps, a building that slides and turns; next: buildings on several levels).
- Connectors: vector data of a server (WFS, ArcGIS), satellite images by date (Copernicus) ([connectors](./design/pages/connectors.md)).
- Guide: screenshots; a teacher's chapter ([guide](./design/pages/guide.md)).

**Waiting for people:** trial by two students at the real table; the school's legal reading of the licence.

## Context — why this plan replaces the big one

A market review (2026) killed the case for the full platform: **Autodesk Forma** (site analysis,
sun/wind/noise-by-time, generative massing, Revit-integrated), **TestFit/Giraffe/Snaptrude**
(feasibility, yield, collaborative BIM), **BuildRZ/Kelfoncier** (French PLU constructibilité), and
mature renderers (Twinmotion/D5/Enscape) already own every pillar. Building the integrated
client-server platform would be a 10–20 person-year race against better-funded incumbents.

**Decision:** build a **narrow internal tool** for the studio's own repetitive front-end grind —
compete with no one, reuse the incumbents, save our hours. First (and only, until it proves out)
target: **the automated Site + PLU dossier** for a French parcel.

The full-platform plan is preserved in git history (`plan.md`, commit `2f064df`) as reference. This
plan supersedes it. Everything not in the MVP below is **explicitly out** (use Forma/Rhino/Twinmotion).

## Goal

Given a French parcel (address or map click), auto-produce a **cited Site + PLU Dossier**: the
applicable zoning + règlement rules (under a hard legal-trust contract), cadastre, and key site data
(sun, risks, transport, topography, environment) as a structured, exportable report — automating the
desktop study we do at the start of every project. **Single-user, local, private. No server.**

The studio then **inputs the client's brief + goal** for that parcel, and a **local agent reviews the
brief against the dossier** — flagging gaps, risks, and unrealistic goals *before* design starts,
including a rough check of the brief's target program against what the PLU envelope actually allows.

## Principles
- **Reuse, don't rebuild.** Free authoritative data only; hand 3D/massing/rendering to existing tools.
- **Trust first.** Keep the PLU legal-trust contract: no source ⇒ "not determined"; citations;
  human-confirm; "not legal advice" disclaimer. A dossier is worthless if it can't be trusted.
- **Output-first.** The deliverable is a **report** (+ a simple map view), not a 3D studio.
- **Minimal stack.** Local single-user; Ollama for on-device LLM. No vLLM, CRDT, Cesium, Electron server.

## Stack (deliberately small)
- **App:** TypeScript + Vite **local web app**, map via **MapLibre GL** with **IGN Géoplateforme**
  (orthophoto / plan) + OSM tiles. Runs on the architect's machine (`npm run dev`); no backend service.
- **Data (all free/authoritative):** IGN **API Carto** (GPU zoning + cadastre), IGN **Géoplateforme**
  (orthophoto, RGE ALTI), **OSM Overpass**/Nominatim (context + geocode), **Open-Meteo** + **NASA POWER**
  (climate/sun/wind), **Géorisques** (flood/hazard).
- **LLM (local):** **Ollama + Gemma 4** (vision optional) for grounded PLU extraction + the report
  narrative. Single-user — no server inference.
- **Report:** Markdown → PDF (print-to-PDF or a small lib). **Cache:** local SQLite/files.

## Repo layout (small)
```
polis/
  index.html · vite.config.ts · tsconfig.json
  src/
    map/            MapLibre setup, IGN/OSM layers, parcel pick + geocode
    data/           providers: apicarto.ts (GPU+cadastre), ign.ts, osm.ts,
                    weather.ts (Open-Meteo+NASA POWER), risks.ts (Géorisques), cache.ts
    plu/            THE core (legal-trust): fetch.ts (GPU zone/doc/prescriptions/SUP),
                    documents.ts (règlement retrieval),
                    rules.ts (PluRule schema + validator: no quote ⇒ 'undetermined'), trust.ts
    brief/          brief.ts (Brief schema: program/GFA, use, height/storeys, budget, goals + free text)
    agent/          review.ts (local agent: brief vs dossier → red-flags, advice, rough capacity check)
    llm/            ollama.ts (local client), prompts/ (extraction, narrative, brief-review)
    report/         dossier.ts (assemble) + template → Markdown/PDF (dossier + brief review)
    ui/             parcel search, PLU sheet (with confirm gate), site panels, brief form, review, export
```

## Milestones

### Milestone A — Parcel + PLU core (the MVP spine)
1. **Parcel selection:** address geocode (Nominatim/IGN) or map click → **cadastre parcel** (API Carto).
2. **PLU lookup (API Carto GPU):** zone code, applicable document (PLU/PLUi/CC/RNU) + approval date,
   prescriptions, SUP/servitudes — shown as **cited facts** (Tier A). RNU / no-document ⇒ say so.
3. **Règlement retrieval + grounded extraction (Tier B):** fetch the official règlement; **Ollama/Gemma 4
   extracts each key rule** (implantation/setbacks, hauteur, emprise/CES, espaces verts, stationnement,
   aspect) **with verbatim quote + article + page**; `rules.ts` validator forces any unsourced field to
   **`'undetermined'`**; user **confirms/corrects** each Tier-B rule. Mandatory "not legal advice" disclaimer.

### Milestone B — Site data
Add the rest of the desktop study for the parcel: **sun/solar** (computed, SunCalc), **risks**
(Géorisques flood/landslide), **transport** (nearby stops via OSM / transport.data.gouv.fr GTFS
static), **topography** (RGE ALTI slope/elevation), **environment** (Open-Meteo climate + air). Each
cached; each a section in the dossier.

### Milestone C — Dossier report + map view
Assemble A+B into a **cited Site + PLU Dossier** (Markdown → PDF) with a small map view (parcel,
zoning overlay, risk/transport layers). Export button.

### Milestone D — Client brief intake + agent review (core, per request)
1. **Brief intake:** a structured `Brief` form tied to the parcel — **required program / GFA**, use
   type, **target height / storeys**, budget (optional), timeline, sustainability/other goals, plus a
   free-text goal. Saved with the project.
2. **Agent review (local Ollama/Gemma 4):** the agent reads the **Brief against the assembled dossier**
   (confirmed PLU rules, envelope, risks, site data) and returns a **red-flag review** — gaps,
   inconsistencies, unrealistic/missing goals, and site-driven risks (flood/heritage/slope/access) —
   plus **advice and questions to put back to the client**.
3. **Rough capacity sanity-check (the killer red-flag):** compare the brief's **target GFA** against a
   *rough* buildable estimate from the **confirmed PLU rules** (emprise/CES × storeys within max
   height, minus setbacks) → e.g. "brief asks ~X m²; PLU envelope allows ~Y m² — likely tight/infeasible."
   Clearly labelled **indicative**, and it uses **only user-confirmed Tier-B rules** (undetermined rules
   are excluded, not guessed).
4. Output folds into the dossier as a **Brief Review** section; **advisory only** — it never overrides
   the PLU legal facts, and cites the dossier data it reasons from. For quantitative feasibility it calls
   the **Feasibility Engine** (below).

### Fast-follows (only if A–D prove they save real time)
- **Fuller buildable capacity** — a proper envelope + massing yield beyond the rough check in D.
- **Studio precedent memory** — local RAG over uploaded past projects.

## Explicitly OUT (use existing tools)
Distributed client-server, CRDT collaboration, web viewer, vLLM; Cesium 3D + Google Photorealistic
tiles; cinematic 4K/video; CAD/BIM (Rhino/IFC) import; massing editor; impact simulation; real-time
transit + traffic-by-time dataviz. → Forma (site analysis/massing), Rhino/Revit (modeling),
Twinmotion/D5 (rendering).

## Verification (does it actually save time?)
- For 3 real French parcels we know: the dossier's **zone + document + date match
  geoportail-urbanisme.gouv.fr**; **every extracted rule has a citation or shows "not determined"**
  (never a guess); site sections (risks, sun, transport, topo, climate) are populated; RNU-only parcel
  is reported as such.
- **Brief review (D):** enter a real client brief on a parcel → the agent flags at least the obvious
  site/PLU problems (e.g. GFA vs envelope, a risk zone, a height cap) and asks sensible client questions;
  the capacity check is labelled indicative and never cites an "undetermined" rule as fact.
- **ROI metric:** time-to-dossier **and** quality of the early brief red-flags vs. doing it manually.
  If it doesn't clearly beat manual on the first few real projects, stop.

## Risks
- **PLU PDF variability** — fail *safe* to "not determined" + link the passage; add OCR only if needed later.
- **IGN/API coverage & limits** — cache aggressively; handle missing docs explicitly.
- **Scope creep** — the whole point is *narrow*; resist re-adding platform features. Ship A–C, measure ROI, then decide.
- **Legal trust** — the extraction validator + human-confirm + disclaimer are non-negotiable (this is the crown jewel).

---

# Feasibility Engine — precise Python scripts (spec)

The quantitative core behind Milestone D. A **pure-Python, deterministic** package that turns
(parcel + confirmed PLU rules + brief + cost/market/finance assumptions) into **regulatory capacity**
and **economic feasibility** metrics, and a **GO / NO-GO / MARGINAL** verdict with the *binding
constraint* and *sensitivity*. **Configurable per product** (residential-for-sale, rental/investment,
office/retail, mixed) — a shared capacity core + two economic engines (promoteur *bilan* and
investment *DCF*). Runs standalone (CLI on a JSON/YAML config) and is importable by the tool.

Stack: **Python 3.11+, `pydantic`** (typed/validated I/O), **`numpy-financial`** (IRR/NPV),
**`pandas`** (monthly cashflow tables), optional `matplotlib` (tornado). Pure functions, unit-tested,
all money in **€ HT** internally (TVA handled explicitly). Every output carries its formula + inputs
for auditability; assumptions are explicit and sourced.

## 1. Required data (all inputs, grouped)

**Parcel** (from the dossier / IGN): `terrain_area_m2` (surface du terrain), parcel polygon (for
setbacks; optional — approximated if absent), `frontage_m`, `existing_building_m2` (demolition),
`slope`/constraints.

**PLU rules** (from the PLU engine — **only user-confirmed** values; `undetermined` ⇒ excluded, never
guessed): `ces` (coef. d'emprise au sol) or `emprise_max_m2`; `hauteur_max_m` and/or `niveaux_max`
(R+n); `recul_voie_m`, `retrait_limites_m` (setbacks); optional `sdp_max_m2` / density cap; `pleine_terre_pct`
/ coefficient de biotope; `stationnement` (places per logement and/or per m² SdP, per use);
`destinations_autorisees`; optional `gabarit`/prospect (height vs street width).

**Program / brief** (from brief intake): per-product list — `product_type`
(`residential_sale|residential_rent|office|retail`), `target_sdp_m2` or `target_shab_m2`,
`unit_mix` (type→count/share + avg SHAB), `floor_to_floor_m`, `ground_floor_use` (mixed).

**Construction costs** (assumptions, French defaults, user-editable): `cost_per_m2_by_product`
(coût travaux), `parking_cost_per_space` (surface vs **sous-sol** — major driver), `vrd_cost`,
`demolition_cost`; fee %: `moe_pct` (archi+BET ~10–13%), `bureau_controle_pct`, `assurance_do_pct`
(~1–2%), `geometre`, misc; `contingency_pct` (aléas); `commercialisation_pct` (of revenue TTC).

**Market** (revenue): for-sale `sale_price_per_m2_by_product` (€/m² — from **DVF** comps, see §5) +
`parking_sale_price`; investment `rent_per_m2_yr_by_product` + `cap_rate` (taux de rendement) +
`charges_non_recup`; `tva_rate` (20 % / 5.5 % zones).

**Finance & targets:** `land_price_asking` (charge foncière), `equity_ratio`/`debt_ratio`,
`interest_rate`, `duration_months` + `construction_curve` + `sales_or_leaseup_curve`;
`target_margin_pct` (promoteur, ~ of CA HT), `hurdle_irr`, `discount_rate`, `required_yield_on_cost`.

## 2. Scripts (module = one responsibility)
```
polis_feasibility/
  models.py        # pydantic: Parcel, PluRules, Program(+products), Costs, Market, Finance, ProductType;
                   #   results: Capacity, Bilan, Investment, Verdict — with per-field provenance
  defaults_fr.py   # French default assumptions + taxe d'aménagement valeurs forfaitaires (annual) + rates
  capacity.py      # regulatory buildable capacity (the architect core)
  program.py       # program areas, unit mix, SdP↔SHAB↔sellable, parking demand, program-fit ratio
  costs.py         # construction + parking + VRD + fees + taxe d'aménagement + contingency
  revenue.py       # sales revenue (for-sale) OR rental NOI + exit value (investment), per product
  finance.py       # monthly cashflow (S-curve costs, sales/lease-up curve) → frais financiers, balances
  bilan.py         # promoteur balance: margin-given-land  AND  residual land value (compte à rebours)
  investment.py    # DCF: cashflows → IRR/TRI, NPV, yield-on-cost, value creation, exit
  feasibility.py   # orchestrator: regulatory gate + economic gate → verdict + binding constraint
  sensitivity.py   # 1-way tornado + break-evens (+ optional Monte Carlo)
  report.py        # JSON + human-readable tables (feeds the dossier Feasibility section)
  cli.py           # run on a JSON/YAML config; also importable as a library
  tests/           # golden cases per product; formula unit tests
```

## 3. How it calculates

**Capacity (`capacity.py`, architect side) —**
- `footprint = min(ces × terrain_area, terrain_area_after_setbacks)`; `emprise_max_m2` overrides `ces`.
- `n_levels = niveaux_max` else `floor(hauteur_max_m / floor_to_floor_m)`.
- `sdp_max = footprint × n_levels × gabarit_factor` (attic/upper-setback factor), capped by `sdp_max` if the PLU sets one.
- Green-space check: `pleine_terre_required = pleine_terre_pct × terrain_area`; feasible only if
  `terrain − footprint − surface_parking ≥ required`.
- Parking: `spaces = ratio × n_logements` (or × SdP); `parking_area = spaces × ~25 m²`; **sous-sol vs
  surface** flagged (drives both cost and green-space).

**Program fit (`program.py`) —** `SHAB = SdP × shab_efficiency (~0.90)`; `sellable = SHAB + weighted
annexes` (balconies/cellars at reduced €/m²); `n_logements = SHAB / avg_unit_shab` (or from unit_mix);
**`program_fit = program_target_SdP / sdp_max`** → regulatory feasible if ≤ 1.

**Costs (`costs.py`) —** `travaux = Σ(area_p × cost_per_m2_p) + spaces×parking_cost + vrd + demolition`;
`fees = travaux × Σ(fee_pct)`; **`taxe_amenagement = SdP_taxable × valeur_forfaitaire × (taux_commune +
taux_departement) + parking component`** (official annual values in `defaults_fr`); `contingency =
(travaux+fees) × aléas`; `cost_total = travaux + fees + taxe + contingency` (land & finance separate).

**Revenue (`revenue.py`) —** for-sale `revenue_HT = Σ(sellable_p × price_p)/(1+tva) + parking_sales`;
investment `NOI = Σ(area_p × rent_p) − charges_non_recup`, `exit_value = stabilized_NOI / cap_rate`.

**Finance (`finance.py`) —** build a **monthly cashflow**: costs disbursed on a construction S-curve,
revenue on a sales/lease-up curve; **`frais_financiers = Σ(interest on negative cash balance × rate)`**
on the debt-funded portion. Feeds both bilan and DCF (no hand-waved lump interest).

**Bilan promoteur (`bilan.py`, for-sale) — two modes:**
- *Margin given land:* `marge = revenue_HT − cost_total − commercialisation − frais_financiers − land_price`;
  `marge_pct = marge / revenue_HT`.
- *Residual land value (compte à rebours):* solve land s.t. `marge = target_margin_pct × revenue_HT`:
  **`charge_fonciere_admissible = revenue_HT − cost_total − commercialisation − frais_financiers −
  target_margin`** → land is affordable iff `admissible ≥ land_price_asking`. (TVA sur marge on land handled.)

**Investment (`investment.py`, rental) —** cashflow: `−land − costs (phased)`, then `+NOI` over hold,
`+exit_value` at end → **`IRR = irr(cf)`**, `NPV = npv(discount_rate, cf)`, `yield_on_cost = stabilized_NOI /
(cost_total+land)`, `value_creation = exit_value − (cost_total+land)`.

## 4. Feasibility assessment (`feasibility.py`)
1. **Regulatory gate:** `program_fit ≤ 1` AND green-space OK AND parking satisfiable AND use allowed.
   Fail ⇒ NO-GO (binding = the failing rule, e.g. "envelope caps SdP at 1 850 m² < 2 400 m² asked").
2. **Economic gate:** for-sale → `marge_pct ≥ target` AND `admissible ≥ asking_land`; investment →
   `IRR ≥ hurdle` AND `yield_on_cost ≥ required`.
3. **Verdict = GO / MARGINAL / NO-GO**, always naming the **single binding constraint** and the gap
   (e.g. "land €4.2 M asked > €3.1 M admissible", or "marge 6.4 % < 10 % target").
4. **Sensitivity (`sensitivity.py`):** 1-way ±10 % on sale price / cost / land (±0.5 pt on cap rate) →
   **tornado**; **break-evens** — max affordable land, break-even sale price, min viable margin; optional
   Monte Carlo over input distributions → P(GO).

## 5. Data sources (reuse free/authoritative)
- **Parcel + PLU:** the tool's dossier (IGN API Carto + confirmed PLU rules).
- **Market prices → `DVF` (Demandes de Valeurs Foncières)** — the free official French transaction
  database → auto sale-price comps by location/product to calibrate `sale_price_per_m2` (with a manual override).
- **Costs / fees / taxe d'aménagement:** French defaults in `defaults_fr` (annual valeurs forfaitaires +
  local rates), user-editable; benchmark sources (FFB/Batiprix) entered manually.

## 6. Guardrails & output
- **Assumptions are explicit and labelled** (indicative), separated from the authoritative PLU facts;
  the engine **never** invents a PLU rule (only confirmed rules enter the capacity math).
- Output: structured **JSON** (all metrics + provenance) + a readable **feasibility report** (capacity,
  program fit, cost breakdown, bilan/DCF, verdict + binding constraint + tornado) that folds into the
  dossier's Brief Review / Feasibility section.
- **Tests:** golden end-to-end cases per product type + unit tests on each formula; a known hand-worked
  bilan must reproduce to the euro.
