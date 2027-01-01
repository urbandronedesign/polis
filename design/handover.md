# Handover: Polis

*31 December 2026. For the owner (a teacher, not a programmer) and for Claude, the coding assistant, at the start of the next session. Short facts only. Where something is unknown, it says so.*

## 1. What Polis is

Polis is a small tool for a design school. It is local, single-user and not for commercial work.
It makes a site and PLU dossier for a French plot, a 2D and 3D volume workshop with sun analysis, and a check of a client brief before design starts.
The steps run in this order. Site analysis first: **Site**, **Règles** (PLU), **Planches**. Then the project: **Brief**, **Études**, **Volume**. Plan: [`plan.md`](../plan.md). Project rules: [`CLAUDE.md`](../CLAUDE.md).

## 2. Where things stand (31 December 2026)

- **Public release: 0.6.0.** It was published on 31 December 2026 for Windows, Mac and Linux. All its builds passed.
- **Main branch:** the release is `b2de556`. This page came after it.
- **After 0.6.0:** the new text of the assistant for comparing volumes (section 5, point 3). It is on main, not in the published version.
- **On trial since 1 January 2027: the setback drawn in « Volume »** (not in the published version). Off at the start: « Réglages », « Essais ». Dashed for the invented test case, solid for the setbacks confirmed in « Règles » (one fixed distance: « H/2 » is not calculated). Not tried on the real table yet. Code: [`src/volume/recul-layer.ts`](../src/volume/recul-layer.ts), [`src/volume/limits.ts`](../src/volume/limits.ts).
- **On trial since 1 January 2027: IGN's plan as vector tiles** (`f8ea842`, on main, not in the published version). Off at the start: « Réglages », « Essais ». Lighter to load and sharp up close; no one-way arrows or building shadows. After « Demi-tour » at the table, the images are used. Not tried on the real table yet: the owner then decides to keep it, change it or remove it. Code: [`src/map/vectorPlan.ts`](../src/map/vectorPlan.ts).
- **Owner's test copy:** runs at `localhost:5173`, with everything that is in 0.6.0 and that new text. It stops when the session or the computer closes.

## 3. What was built lately

- **« Études »** (new step between Brief and Volume). Steps 1a, 1b, 2, 3, 4 and 5 are all marked built in the plan. It holds several proposals on one wall, a table, a choice with reasons, and a document part. Plan: [`design/formal-studies-plan.md`](formal-studies-plan.md).
- **« Forme »** (shape editing in the workshop). Steps 1 to 6 are built. Step 7 (open and cut free shapes, import simple Rhino or Blender models) is **not started**. Plan: [`design/shape-editing-plan.md`](shape-editing-plan.md).
- **Terracing (« gradins »)**: steps D1 to D7 are built. Plan: [`design/platforms-plan.md`](platforms-plan.md).
- **Earthworks, step 1** is built: soil choice, bank limits, check list with sources. Steps 2 to 6 are not started. Plan: [`design/earthworks-rules-plan.md`](earthworks-rules-plan.md).
- Changes are listed in [`CHANGELOG.md`](../CHANGELOG.md). The top section is 0.6.0.

## 4. What to do next, in order

**For people (the owner and the school):**
1. Two groups of students try « Études ». Once on the real 85-inch table. So far only simulated fingers were used.
2. Two students try « Forme ».

**For Claude:**
3. Nothing urgent. The two « Servitudes » faults of the A3 document (row cut at the bottom, broken accents) were corrected on 1 January 2027: `split()` in [`src/document/pages.ts`](../src/document/pages.ts) and [`src/data/accents.ts`](../src/data/accents.ts).

**Before the next release: the GitHub security alerts** (read on 1 January 2027)
- 31 alerts, two packages: `tar` (29) and `minimatch` (2). `npm audit` adds one for `semver`. All three come with `electron-builder` 26, which makes the installers. None is in the app that students use: `npm audit --omit=dev` finds 0.
- The risk is for the computer that builds, if a download were booby-trapped. Low, but those builds make the public installers.
- **Check whether `electron-builder` 27 is out** (`npm view electron-builder dist-tags`). Its alpha 18 already asks for corrected versions of the three. Do not release with an alpha.
- If 27 is not out: force the corrected `tar` (8.2.1 or later) and `minimatch` (11.0.8 or later) with `overrides` in `package.json`. Not tried yet.
- Either way, test the Windows, Mac and Linux installers before publishing.
- Never run `npm audit fix --force`: it goes back to an older `electron-builder`.
- Leave the alerts open on GitHub until then. Read the list again: new ones may have come.

**Later, only when the owner says so:**
- Step 7 of « Forme ».
- Steps 2 to 6 of the earthworks rules.
- Cleaning up old test copies.

## 5. The owner's answers (31 December 2026)

1. **Paid standards (AFNOR, CSTB, Batipédia): is there free access?** Yes, by going to a library.
   - The [BnF](https://www.bnf.fr/fr/reef-classique-base-de-donnees-sur-la-construction) in Paris offers « Reef Classique » on the computers of its reading rooms: all the DTU and the Eurocodes, in full text.
   - Its public library (François-Mitterrand) is [free from 17:00 to 20:00](https://www.bnf.fr/en/prices-entry-libraries-and-cultural-programme). **Ask the BnF first** that Reef is on those computers and not only in the research rooms.
   - The [AQC memo on foundations of houses](https://qualiteconstruction.com/wp-content/uploads/2024/05/Memo-Chantier-Fondations-Maisons-Individuelles-AQC.pdf) is a free PDF. It is a summary, not the standard.
   - The FFB and CAPEB site guides are for their members only.
   - The school's own library may already subscribe to Reef or to AFNOR's CObaz. Not asked yet.
   - Until someone has read a figure in a legal copy, it stays « hypothèse ». Never copy the text of a standard.
2. **Who checks the slope values?** Nobody for now. They stay marked as not checked.
3. **The assistant's text `comparer-volumes`:** the owner agreed to the change. Version 1.1 speaks of proposals. It has not been tried on a real model.

## 6. How we work

- **Commit, push, release, or replace the test copy only when the owner asks, each time.** Never on our own.
- **PLU rules need an official source.** No source means "not determined". Never guess.
- **Polis never says a proposal complies** with the rules, and never says one is the best. It gives facts. People choose.
- **Important work is reviewed by a different agent** than the one that wrote it.
- **At most 3 agents at once.** Give each one a small task.
- **Google 3D tiles are for looking only.** No measuring, tracing, copying into documents, or showing next to another map.
- **Projects, databases and keys never go to git.** The repository is public. No email address, no key, no server address and no personal folder path in any file.
- Use repository-relative links in documents.

## 7. Useful commands for Claude

- Type check: `npx tsc --noEmit`
- Tests run in two halves, side by side:
  - `npx vitest run --shard=1/2 --maxWorkers=3`
  - `npx vitest run --shard=2/2 --maxWorkers=3`
  - With 4 workers each, five timed tests failed from load. They passed again alone or with 3.
- **How a release is made** (first, the security alerts: section 4):
  1. In `CHANGELOG.md`, rename the section « À venir » to the version number.
  2. Set the version in `package.json`, and in `package-lock.json` (two places).
  3. Commit.
  4. Push `main`.
  5. Push the tag `vX.Y.Z`.
- Only do these steps when the owner asks.

## 8. Unknown or not checked

- How « Études » and « Forme » feel to students: nobody has tried them yet.
