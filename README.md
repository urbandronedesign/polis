# Polis — Site + PLU Dossier & Feasibility (France)

A **teaching tool for a design school** (not for commercial work): it starts with the **analysis of a site**
(climate, sun, relief, risks, transport, maps, then the PLU rules, each with its source). The **project comes second**: a brief that
starts from what the site says, then volumes in 2D and 3D. Local, single-user, private.

> **Status:** 🚧 MVP feature-complete (A–D). The **feasibility engine**
> ([`polis_feasibility/`](./polis_feasibility)) and **Milestones A–D** — parcel + PLU legal-trust core,
> site data, cited Markdown→PDF dossier, and **client brief intake + local agent review** with a rough
> capacity check + feasibility-config export — are implemented and tested (**30 Python + 64 TypeScript
> tests**). Next is real-parcel ROI validation (see plan.md “Verification”). See [`plan.md`](./plan.md)
> for the roadmap and [`design/MASTER.md`](./design/MASTER.md) for the design system.

> **History:** an earlier Desktop 3D Studio (Electron + CesiumJS + distributed platform) was
> deliberately dropped after a 2026 market review — see `plan.md` context. That plan is preserved in
> git history at commit `2f064df`.

## What it does
- **Parcel → PLU** — geocode or click a parcel; fetch zoning + applicable document (IGN **API Carto GPU**), then extract the règlement rules under a strict legal-trust contract.
- **Legal trust** — every rule shows a **verbatim quote + article + link**, or is honestly marked **not determined**; you confirm each extracted rule; downstream logic uses **only confirmed rules**. Advisory — *not legal advice*.
- **Site data** — sun/solar, risks (Géorisques), transport, topography (RGE ALTI), climate/air (Open-Meteo / NASA POWER) — assembled into a cited dossier.
- **Maps for boards** — 29 maps to scale (SVG or PDF, A4 to A1): built fabric, environment, transport, population, risks. Each sheet prints its sources, dates and limits; what is not covered or not retrieved is never drawn as “nothing here”.
- **Volume workshop** — draw and push/pull floors in 2D and 3D, live sun-hours map on roofs measured by IGN, DXF export, Google's 3D city as a preview (own Cesium key).
- **Brief review** — enter the client's programme + goal; a **local agent** flags gaps, risks, and unrealistic goals against the dossier, including a rough capacity check.
- **Guide** — F1 opens a guide in French and English: every feature, the data sources, the methods and their limits. It works offline.
- **Connectors** — backgrounds from your own accounts (Mapbox, MapTiler, ArcGIS, HERE…) or your school's WMS and tile servers. Keys are encrypted on your computer; for looking only.
- **Feasibility** — the Python engine returns regulatory capacity + **bilan promoteur / residual land value** and **investment DCF/IRR**, with a **GO / MARGINAL / NO-GO** verdict, binding constraint, and sensitivity.

## Tech stack
| Layer | Choice |
|---|---|
| App | TypeScript + **Vite**, in an **Electron** window or a browser; local Node server (`server/`) |
| Map | **MapLibre GL** — IGN Géoplateforme + OSM tiles |
| LLM | Assistant and brief review only: a model of your choice (local Ollama, a school server, or a paid service). PLU rules are read **without AI** |
| Data | IGN API Carto (GPU + cadastre) · Open-Meteo · NASA POWER · Géorisques · OSM · **DVF** (market comps) |
| Feasibility engine | **Python 3.11+**, `polis_feasibility` — **pure stdlib, zero dependencies** (dataclasses + hand-rolled IRR/NPV) so a hand-worked bilan reproduces to the euro with nothing installed |

## Run

```bash
# App (Milestone A) — parcel + PLU core
npm install
npm run dev            # http://localhost:5173  (needs internet for IGN/BAN)
npm run test           # TypeScript tests, about a minute
npm run check          # types and tests, as GitHub does at each push

# Feasibility engine — no install needed
python -m unittest discover -s polis_feasibility/tests -t .                 # 30 tests, golden to the euro
python -m polis_feasibility.cli polis_feasibility/examples/tilleuls.json    # sample bilan → GO
```

### Desktop app

Download the latest version: [Windows](https://github.com/urbandronedesign/polis/releases/latest/download/Polis-Windows.exe), [Mac, Apple chip](https://github.com/urbandronedesign/polis/releases/latest/download/Polis-Mac-Apple.dmg),
[Mac, Intel](https://github.com/urbandronedesign/polis/releases/latest/download/Polis-Mac-Intel.dmg) (opened in an automatic test, not yet tried on a real Intel Mac), [Linux](https://github.com/urbandronedesign/polis/releases/latest/download/Polis-Linux.AppImage). On Windows and Linux it then offers new versions by
itself; on a Mac it opens the download page. What changed: [CHANGELOG.md](CHANGELOG.md).

To publish a version: set `version` in `package.json` (`npm version 0.3.0 --no-git-tag-version`), describe it in `CHANGELOG.md`, commit
and push, then `git tag v0.3.0 && git push origin v0.3.0`. [release.yml](.github/workflows/release.yml) builds the three systems, opens each app,
and publishes only if all three work. A tag with a hyphen (`v0.3.0-rc.1`) is a trial that installed copies do not see.

To build it here:

```bash
npm run app            # build, then open the desktop window
npm run app:build      # installer: release/Polis-Setup-<version>.exe (per user, no admin rights)
npm run app:test       # drive the built app: search, 3D workshop, drawing kept after closing
npm run lab            # after a build: share it with a few PCs of a private network, see design/lab-server.md
npm start              # after a build: the same app in an ordinary browser, http://127.0.0.1:41730
```

- The installer is not signed: Windows SmartScreen warns about an unknown program (*More info*, then *Run anyway*).
- Drawings and the PLU knowledge base are in `%LOCALAPPDATA%\Polis\app`. Uninstalling keeps them.
- Work done in a web browser is not carried over. The PLU knowledge base can be moved with export/import in the settings;
  drawings, briefs, settings and conversations cannot yet. The Cesium key is shared by both.
- **Project file (`.polis`):** *Enregistrer le projet* (Ctrl+S) and *Ouvrir un projet…* (Ctrl+O, or drop the file on the window). It holds the parcel, the drawing, the brief and the street width; never keys, conversations or PLU rules.
- Why Electron, and what comes next: [`design/desktop-app.md`](./design/desktop-app.md).

PLU rules are read from the official règlement without AI. A model is only needed for the assistant and the brief review.

## Documentation
- [`plan.md`](./plan.md) — what remains, roadmap (A–D) and the feasibility engine spec.
- [`design/MASTER.md`](./design/MASTER.md) — design system tokens; [`design/system/index.html`](./design/system/index.html) — live catalogue.
- [`CLAUDE.md`](./CLAUDE.md) — project instructions & the PLU trust rule.

## License
**Education only, non-commercial.** © 2026 urbandronedesign. Free for teaching, coursework, academic research and personal learning; any commercial or professional use needs a written agreement. This is not an open-source license. See [`LICENSE`](./LICENSE). Third-party libraries and data keep their own licenses.
