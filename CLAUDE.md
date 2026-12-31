# Polis — project instructions

**Teaching tool for a design school (not commercial work): an automated Site + PLU dossier for French
parcels, a 2D + 3D volume workshop with sun analysis, a project-brief review, and a Python feasibility
engine (hidden in the app).** Local, single-user, private. It automates the front-end
desktop study (zoning, règlement, cadastre, site data) and checks a client brief against it before
design starts.

> **History (important):** an earlier, much larger vision — a Desktop 3D Spatial Studio
> (Electron + CesiumJS + distributed client-server + collaboration + agents) — was **deliberately
> abandoned** after a 2026 market review (Autodesk Forma, TestFit/Giraffe/Snaptrude, BuildRZ/
> Kelfoncier already own those pillars). That full plan is preserved in git history at commit
> `2f064df`. **Do not resurrect it** unless the user explicitly asks. This repo is now the narrow tool.
> **One exception, asked for by the user on 2026-12-27:** CesiumJS shows Google's 3D tiles in the workshop's
> "Vue réaliste" (`src/realistic/`), with the user's own Cesium ion key. For looking only: Google's terms bar
> measuring, tracing, copying it into documents, or showing it beside another map.

## Read first
- [`plan.md`](./plan.md) — the current roadmap (Milestones **A–D**) + the **Feasibility Engine** spec (`polis_feasibility`, Python).
- [`design/MASTER.md`](./design/MASTER.md) — design system tokens (colour light/dark, type, provenance system, components). Source of truth for any UI.
- [`design/system/index.html`](./design/system/index.html) — the live catalogue of the design system (open by double-click; `src/styles/system.test.ts` enforces it). Text sizes and spaces always come from `src/styles/tokens.css`.

## Workflow (user's decision, 27 December 2026)
**Site analysis first, project second.** Analyse: Site → Règles (PLU) → Cartes. Projet: Brief → Études → Volume. The brief starts from the
site synthesis (`src/site/synthesis.ts`). New features go into the step they serve; keep this order in the UI and in exports.

## Stack (current)
- **App:** TypeScript + **Vite** local web app; map via **MapLibre GL** (IGN Géoplateforme + OSM tiles). No server.
- **LLM:** **Ollama + Gemma 4** locally (grounded PLU extraction + brief review). Single-user.
- **Data (free/authoritative):** IGN **API Carto** (GPU zoning + cadastre) + Géoplateforme, OSM Overpass/Nominatim, Open-Meteo, NASA POWER, Géorisques, **DVF** (market comps).
- **Feasibility engine:** separate **Python 3.11+** package (`pydantic`, `numpy-financial`, `pandas`) — regulatory capacity + promoteur bilan / residual land value + investment DCF/IRR, configurable per product.

## Non-negotiable rule — PLU legal trust
This is the crown jewel. Never state a règlement rule unless it's backed by a trusted legal source
(IGN GPU / official document). **No source ⇒ `not determined`** (a validator forces this — never guess).
Every rule shows a verbatim quote + article + link. The user confirms each extracted (Tier-B) rule
before it feeds capacity/feasibility; **logic uses only confirmed rules**. Every PLU output carries a
"advisory decision-support — not legal advice" disclaimer.

## Skills
- **`ui-ux-pro-max`** — invoke before any UI work (panels, components, colour/type, a11y). Read
  `design/MASTER.md` first and follow its tokens; put per-screen deviations in `design/pages/<page>.md`.

## Working etiquette (this user)
- **Commit only when asked** ("commit and push"); don't auto-commit. Use the local git identity already
  set; commits use the GitHub **noreply** email (keep the user's Gmail out of history).
- Repo is **public** at `github.com/urbandronedesign/polis` (default branch `main`).
- The user values **decisive, honest assessments** over agreement — give clear go/no-go calls.
- `graphify-out/` and the local `Cesium 3d tile app.docx` are not committed; `.env` is git-ignored.
- **Agents:** use `polis-builder` (Sonnet) for well-specified work. Use Opus only for PLU rules,
  roof geometry, physics, security and final reviews. At most 3 agents at once; give each one a small task.
