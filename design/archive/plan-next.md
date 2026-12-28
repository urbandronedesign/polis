# Polis: next plan

27 December 2026. Version 2, corrected after review by a specialist in web 3D and design teaching. The review's verdict was "go, after corrections, and do about half".

Other plans stay valid for their details: [layers and density](site-analysis-3d-plan.md), [shared database](shared-database-plan.md), [new layout](../pages/workflow-ux.md). This one sets the order across all of them. Technical details are in the annex.

## 1. Verdict

1. **Finish before adding.** Many pieces of work are open and the latest are not saved to GitHub. The first phase adds nothing new and has an end date.
2. **Then help students make things:** a site synthesis, a field survey, two variants, a cut model, a printed board. These are worth more than extra layers of data.
3. **The 3D view is already fluid.** The real slowness is elsewhere: data downloaded again and again, the hour slider, and storage that fills up.
4. **Stop after phase 4 and test with a class.** What follows depends on what students actually use.

## 2. Phases

Each phase ends with a version tested in the real app, a review by a specialist who did not build it, and a save to GitHub when you ask for it.

| Phase | Content | After this, a student can… | Done when |
|---|---|---|---|
| **0. Close** (5 working days at most, no new work) | Each open piece is finished, switched off or postponed. Speed measured on a quiet PC | …use everything in the app without meeting a half-built part | One clean version; all tests pass |
| **1. Reliable** | One dependable store for data; weather downloaded once; roofs kept; lighter start; clear PLU wording; new frame of the app | …reopen a site at once, even on another school PC | A second PC reopens a parcel without downloading site data |
| **2. First studio result** | Site screen by theme; field survey; one-page synthesis; each PLU rule explained on a section | …visit, come back, and print a sourced synthesis of the site | Two students do it without help |
| **3. Draw and compare** | Plan, section and 3D open together; fast hour slider; series of sections; two variants side by side | …test a volume in section and sun, and compare it with another | Hour slider under 0.1 s |
| **4. Make** | Cutting file for the site model; sheets gathered in one place; A1 board; then 3D-print file | …cut the model and print a board to scale | One model cut and measured; one board checked with a ruler |
| **Stop: test with a class** | | | Students choose what comes next |
| **5. On demand, one at a time** | Section and relief inside the Site screen; effect on neighbours; view study; shared database; existing building sheet; water | | |

**If the course starts early, stop after phase 2.**

### Rules for phase 0

- Save a safe copy first, with your agreement.
- **Roofs** below the quality bar stay flat blocks, marked "non déterminé".
- **Nantes** stays marked "non vérifiée" until its checks pass.
- **Blender import, chat and simulations** ship only after their review; otherwise they are switched off, not deleted.

## 3. New features

Size compares the work: S is small, M medium, L large.

| Feature | What it gives | Size | Limits it must respect |
|---|---|---|---|
| **One-page site synthesis** | Three strengths, three constraints, three questions, each linked to a source or an observation. The bridge from analysis to brief | S | Written by the student. Polis brings the facts, not the conclusions |
| **Field survey, simple version** | A sheet to print and take on site; then notes and photos placed on the map | M | No phone app. Hidden position data removed on export. Students avoid or blur faces and number plates |
| **PLU rule explained on your section** | Shows how height, setback and ground cover are measured on this parcel | S | The definition is quoted from the document |
| **Section series** | Parallel sections at a chosen spacing; measured street profiles | S | Says when a width is measured at an angle |
| **Two variants** | Same views, same figures, side by side | M | No score, no ranking |
| **Cutting file for the site model** | Terrain layers, engraved building outlines, numbered building blocks. You enter the sheet size, card thickness and cutting width | M | Tested by cutting one flat and one sloping site at 1:500 |
| **3D-print file** | The site as one closed solid, with a gap for the project | M | Minimum wall thickness; simplified roofs |
| **A1 board, simple version** | Existing maps, plan and sections placed on one sheet | M | True scale on paper. Frames that update themselves only if students ask |

### On demand, after the class test

| Feature | Condition |
|---|---|
| **Effect on neighbours** | Extends the present "with / without project" sun comparison. By façade area, since windows are unknown |
| **View study** | Large: Polis covers 200 m around the parcel today and monuments need 500 m or more. It shows what a point can see. It never decides "covisibilité", which is the ABF's judgement. An official perimeter replaces the 500 m circle where one exists |
| **Existing building sheet** | Age, material and energy class, marked "estimé" where they are. One flat's label is never given as the building's. No owner names. Permits: "autorisations publiées", never "aucun permis" |
| **Water on the site** | Low points, slope and permeable share. No rain volumes until a source with a clear licence is found |
| **Sun on roofs** | Only on roofs that pass the quality bar |
| **Volume allowed by the rules** | Only when PLU reading has passed its tests, and from confirmed rules only. No capacity figure |
| **Teacher's view** | When a teacher asks for it |

### Not recommended

- Price prediction, price at a named address, capacity totals, site score.
- Wind comfort or safety classes, or any wind study: they need an expert and a validated model. (An approximate wind between buildings, marked as a trial, exists to compare and understand: `src/analysis/windfield`.)
- Copying Google's 3D: barred by their terms.
- Several people editing the same project at once.
- Generated images of the project inside Polis: they blur what is measured and what is imagined.
- One control for all dates and hours: a large change for little new knowledge.

## 4. What to make faster or lighter

In order of use. Letters refer to the annex.

| Problem | Today | Change | Target | |
|---|---|---|---|---|
| Data is lost or downloaded again | Storage holds about 5 MB. School PCs probably download relief and weather each time (to be tested on a second PC) | One dependable store, with room, that never competes with drawings | Nothing downloaded twice | a |
| Weather for simulations | Each parcel about 1 km further downloads the whole département again: 9 MB in Paris, 24 around Lyon | Download once per département, keep it ready per station | One download | b |
| Roofs calculated at each opening | Several seconds | Keep the result; show the parcel's surroundings first | Immediate when reopened | c |
| Hour slider | 0.2 to 0.5 s on a busy PC | Redraw only what the sun changes | Under 0.1 s | d |
| Start of the app | 1.6 MB of code | Load the PDF reader only when a règlement is opened | About 1.15 MB, kept only if the start is really faster | e |
| Neighbouring parcel | 36 requests | Ask once per map square, with the shared database | 12 or fewer | f |
| Broken versions go unnoticed | Tests are run by hand | Run them at each save to GitHub; check the data services weekly from a school PC | An error is seen the same day | g |
| Local AI model slows the PC | It can use the whole processor | Prefer the school's server; free the memory after use | PC stays usable | h |

**Leave alone:** 3D fluidity (17 ms a frame, even on a busy PC), memory (48 MB), the Google view's size, the 3D engine.

## 5. Risks

| Risk | Answer |
|---|---|
| Too much at once on one laptop | Three pieces of work at a time, one owner per file |
| Phase 0 never ends | Five working days, then unfinished work is switched off |
| A public service closes or changes | The app says "non récupéré", never "aucun"; weekly check |
| Fine drawings taken for truth | Measured and estimated never look alike; each roof shows its error |
| Features nobody uses | Two students try each phase |

## 6. For you to decide

1. **When does the next course start, and what do students hand in?** This decides where to stop.
2. **What sheet size does your laser cutter take?** Needed for the cutting file.
3. **Which PC is the school's server,** and can it stay on?
4. **May I save the present work to GitHub** once phase 0 has cleaned it?

## Annex: technical details

| | Finding | Change and check |
|---|---|---|
| a | When localStorage is full, `cacheSet` wrote to memory but `cacheGet` read only localStorage: answers were lost (`src/data/cache.ts`; fixed with this version, with a test). Lab PCs open Polis over http, where the browser's Cache Storage (LiDAR in `volume/roofs.ts`, hourly weather) is not available | Move site data, relief, roofs and weather to IndexedDB, with a size limit, oldest first. Merge identical requests in progress. Test on a second PC over http |
| b | `simulation/weather.worker.ts` keys by 0.01° cell. The wind rose is not concerned: it keeps a summary for 30 days | One file per station and period; keep hourly values, which simulations need. Two parcels 3 km apart cause one download; same results on 5 stations |
| c | LiDAR heights are kept; roof results, BD TOPO and ground are not. `roof.worker.ts` returns everything at once | Keep by data version and calculation version; send in batches, parcel first |
| d | Each step redraws shadows and rebuilds the whole plan (`plan2d.ts`, `drawings.ts`), fixed layers and roof-on-roof shadows included. The section is not redrawn | Profile first. Draw fixed layers once; ground shadows while dragging, roof shadows on release. On battery, fewer soft-light images (48 today) if measurement confirms the cost |
| e | The PDF library (452 kB) enters the first file through `main.ts` → `plu/documents.ts`. The map (803 kB) is needed at once | Dynamic import. Measure the start before and after on a quiet PC |
| f | Already specified | Step 2 of the shared database plan |
| g | No automation today | Types, tests, build on push. Service check run locally, as foreign servers may be refused |
| h | gemma3 has no tool support and used most of the processor during tests | Settings only |
| – | `workshop.ts` has 924 lines | Split by task in layout slice 5; counted there |

Layout slices by phase: 1 and 2 in phase 1; 3 and 4 in phase 2; 5 and 6 in phase 3; 8 in phase 4; 7 on demand.

Built size: 31.2 MB, of which Cesium 22.9 and Rhino's reader 3.7, both loaded only when used. Timings were taken on a very busy PC and must be repeated.
