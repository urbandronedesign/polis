# Ground that adapts to the building: plan

*29 December 2026. Step 1 is built as a trial (Réglages, « Essais »), to be shown to the school before step 2. Its limits were removed the same day (section 9): only the trial on the real table is left. Plan reviewed against the code and by calculation by an independent agent (grading and real-time terrain); its corrections are in.*

**Goal.** In the maquette, the student slides, turns or raises a building and the ground answers at once: platform, banks, retaining walls, and the cubic metres
dug and brought. The question it teaches is « how does my building meet this slope? », not « how much does the digger cost? ».

## 1. What others do (searched on 29 December 2026)

| Tool | What it does | What we keep |
|---|---|---|
| [TestFit](https://support.testfit.io/knowledge/cut-and-fill) | Banks at a set ratio made by itself around the footprint; one button finds the level where cut equals fill; figures follow the footprint (its own statements) | The closest to the request: automatic banks, balance |
| [Snaptrude](https://snaptrude.com/blog/cut-fill-earthwork-calculator-site-grading) | Cut and fill update while the building or its level moves; points out where the slope calls for a retaining wall | Live colours, walls pointed out |
| [Forma](https://blogs.autodesk.com/forma/2026/01/19/my-top-five-favorite-features-of-forma-site-design-in-2025/) | Platforms drawn by hand, live volumes, slope in ratio or per cent. Nothing found on platforms that follow a building | Slope as a ratio |
| [Vectorworks](https://app-help.vectorworks.net/2026/eng/VW2026_Guide/SiteModel1/Concept_Site_model_modification.htm) | « Pad » inside « grade limits »; pad with a retaining edge | A limit that earthworks never cross |
| [Revit](https://help.autodesk.com/cloudhelp/2024/ENU/Revit-Model/files/GUID-96E50D3B-2CF9-4F47-9C40-B689D114C521.htm) | Existing ground kept, a copy is graded, the two are compared | Natural ground is never changed |
| [Docofossor](https://dbt.arch.ethz.ch/project/docofossor) (ETH Zurich, Grasshopper) | Regular grid and distance functions; volumes from the grid before and after | **The method** |

French guidance says it in other words: build with the slope, limit and balance cut and fill
([CAUE 13](https://www.caue13.fr/sites/default/files/2020-12/04_construire_pente_v%201.pdf),
[UDAP Hautes-Alpes](https://www.culture.gouv.fr/Media/Regions/Drac-Paca/Files/Aides-demarches/Demarches-et-conseils-architecture-patrimoine/Fiches-conseil/udap-hautes-alpes/construite-avec-la-pente)).
A flat platform must therefore not be the only choice, nor look like the right one.

## 2. Today in Polis
- One ground for everything: IGN heights every 2.5 m on 400 × 400 m (`Ground` in `src/volume/site3d.ts`). Nothing changes it.
- One level for the whole project, `baseZ` (« Sol fini »), set once to the mean of the parcel's corners. Slide the building downhill: it floats or sinks.
- Volumes start at or above that level (`from >= 0`): no building lower than the others without moving the zero.
- The section draws the natural ground straight through the building.

## 3. The experience

A section « Terrain » beside « Sol fini » in the « Projet » panel. Two questions, in this order.

**1. How does it meet the slope?**
| | The ground | Step |
|---|---|---|
| « Aucun » (default, today) | untouched: every existing project stays as it is | – |
| « Terrasser (déblai-remblai) » | flat under and around the building (margin 0 to 10 m), then banks | 1 |
| « S'encastrer » | dug or filled only under the building; outside, untouched against its walls | 2 |
| « Sur pilotis » | untouched; the height under the floor is shown | 2 |
| « Accompagner la pente (gradins) » | each building at its own level | later |

**2. At what level?** « Fixe » (today), « Au plus bas », « Au milieu » (mean of the ground under the building), « Au plus haut », and « Équilibré » (as much dug as brought), offered for
« Terrasser » only. Other than « Fixe », the level follows the building while it slides. Typing a level or pulling it by hand returns to « Fixe », and says so.
The building's footprint is that of the volumes standing on the lowest floor.

**While dragging:** the ground moves with the building, colours show what is dug and brought, one tip near the hand gives level, dug, brought. On release the panel gives:
- dug, brought, difference (m³ in place: how much earth swells depends on the soil, which Polis does not know); deepest cut, highest fill;
- length and greatest height of retaining walls; trees whose foot changes by more than 20 cm;
- **ground floor against the pavement at the entrance**: difference and length needed at 5 %. The student places the entrance; the pavement's height is IGN's, so approximate;
- height above the natural ground **and** above the finished ground.

**Section:** natural ground dashed (« TN »), finished ground full (« TF »). It is what a teacher asks for first, so it comes with step 1.

**Colours.** Dug = yellow, brought = red, common on French drawings though no binding rule was found; hatching in two directions and a sign as well, never colour alone. To confirm with the school.

**Hands.** No new tool: sliding, turning and the existing height handle. The margin and the ratios are fields. Everything works by finger.

## 4. The method

Natural ground N(p) is never changed. Finished ground F(p) is recomputed from it each time. For a platform at level P and a point at distance d from its edge:

    on the platform:             F = P
    elsewhere on the parcel:     F = clamp( N,  P - d / b_fill,  P + d / b_cut )
    outside the parcel:          F = N

`b` is the bank's ratio, horizontal over vertical: 3/2 for fill and 1/1 for cut, the usual course values, plus a gentle planted 3/1. Editable and written as assumptions.
The clamp finds the foot and the top of each bank by itself. Checked: continuous, right at concave corners and around courtyards.

- **Several platforms** (gradins): F = clamp( N, max(Pᵢ − dᵢ / b_fill), min(Pᵢ + dᵢ / b_cut) ). A wall is needed only where the lower bound passes the upper one. Taking « the nearest platform »
  instead would make a false step: 2.34 m in the reviewer's case.
- **At the edge of the parcel** the platform's margin is cut off. Where F and N do not meet, the jump is a retaining wall, drawn with its height. Where the building itself crosses the limit: the same, and said.
- **Steep ground:** a fill bank at 3/2 never meets a slope of 67 % or more, a cut bank at 1/1 never one of 100 %. It then runs to the limit and ends in a wall.
- **« Équilibré »:** brought minus dug never decreases as P rises, so halving the interval works (12 rounds: 0.25 m³ apart out of 46 in the reviewer's test).
- **Volumes:** cells crossed by the platform's edge or by the parcel's limit are cut to their true area. Without that, a buried building's volume is wrong by 7 % and trembles by 4 m³ while it slides.
- **Cells** of 0.5 m on the parcel (1 m above 120 m wide), interpolated from the 2.5 m ground already loaded. No second request to IGN: two « natural » grounds would disagree at their seam.

| Measured today in Node, heights and volumes | Platforms | Time |
|---|---|---|
| 241 × 241 (120 m at 0.5 m) | 1 of 8 sides | 3.3 ms |
| 241 × 241 | 3 of 12 sides | 12.5 ms |
| 321 × 321 | 4 of 30 sides | 66 ms |

The light on the mesh (normals) adds about 6 ms for 241 × 241. One building fits in a frame; beyond, 1 m cells while the hand moves and the full grid on release.

**A trap: the drag would feed on itself.** The plane on which a volume slides is read from the building's level at every movement. If the level follows the building, the plane moves, so the building moves again. On a
20 % slope this runs away when the view is lower than 11°. The plane must be frozen for the whole gesture.

## 5. Which ground each part reads

| **Natural**, always | **Finished** |
|---|---|
| Heights compared with a PLU rule | 3D view, maquette (board, relief lines, cut faces), plan, contour lines |
| Neighbours' roofs from LiDAR, far relief, transport | Section: both |
| Site analysis: it describes the site before the project | Sun, shadows, facades, views: only the state « with the project » |
| Imported models placed « au sol » | Planted trees, colour layers laid on the ground |
| Google view: its ground cannot be reshaped, and it says so | Rain running off (it has its own 400 m grid: ours is stamped into it) |
| Wind: it only places its arrows on the ground | DXF: both, on two layers |

The outline of the parcel is drawn flat at the building's level today: it must lie on the ground.

**PLU.** Which ground a height is measured from differs by town: a rule like any other, quoted from the document or « not determined ». Polis shows both heights and never chooses. Earthworks
needed by a building permit are not counted in the thresholds of R. 421-23: at most a line in the guide, once read on Légifrance. No alert.

## 6. Data
- A new part « terrain » in `src/project/parts.ts`: way, level rule, margin, ratios, entrance. **Not** a field of the project: today's reader keeps only the fields it knows, so an older Polis would lose it silently.
  An unknown part is kept and written back, already in 0.3.0.
- One setting for variants A and B. Their level is worked out for each from its own footprint; `baseZ`, which they share today, stays the « Fixe » level.
- The level is worked out inside the edit itself, so that sliding a building and its new level are **one** undo.
- The finished ground is never saved, only recomputed. A new type, so that the compiler refuses the wrong ground: 42 files read it today.

## 7. Steps

| | Content | Size |
|---|---|---|
| 0 | Decide part and variants (section 6); freeze the drag plane | small |
| 1 | **Trial behind a switch, one building:** « Terrasser », levels « Fixe » and « Au milieu », live in 3D; walls; dug and brought; section with TN and TF; parcel outline on the ground. Not saved. Shown to the school before going on | medium |
| 2 | « S'encastrer » with exact edges, « Sur pilotis », « Équilibré », other levels, entrance and pavement, saved, undo, touch | medium |
| 3 | Plan, contour lines, maquette, colour layers, DXF, trees touched | medium |
| 4 | Sun, shadows, facades, views, water. The sun engine keeps one ground for its three states: it must get one more for « with the project », without emptying what is already worked out | **large** |
| 5 | Gradins: each building at its own level | large |
| 6 | Guide in French and English, check on real slopes | small |

**In the 3D view:** the ground is built today together with all the neighbours; it needs its own update. The coarse ground must be opened under the fine one, or it would cover what is dug.
The maquette's painted base must follow.

**Tests.** Volumes against exact shapes, within 1 %, and steady while the box slides by 5 cm; F = N outside the parcel, always; « Équilibré » within 1 %; no run-away on a 20 % slope seen from 8°; one frame per movement
at 1366 × 768 on the table's PC.
**Real sites:** steep parcels in Paris (Montmartre, Belleville) and Nantes (butte Sainte-Anne). Most others there are almost flat: the panel says « terrain presque plat » rather than show a few centimetres as a result.

## 8. Risks
- **Two grounds in one program:** the danger is a part that reads the wrong one. Hence the separate type, and the table above as the list to check.
- **False precision:** the figures compare options; they are not a quantity survey. Rounded to 5 m³, 10 m³ above 100, with that sentence beside them. IGN's ground every 2.5 m does not see a low wall or a step.
- **« Forme » changes the same files.** Its step 1 goes first.

## Not included
Second IGN request, wind, split levels inside a building, chat tool, roads and ramps, drainage, soil types, cost, stability of banks or walls.

*Not checked: the table's PC, the school's habit for colours, the article on Légifrance.*

## 9. Second round: removing the limits of step 1 (29 December 2026)

Asked by the user: « solve all the limits ». Still behind the switch in Réglages, « Essais ».

| Limit | Answer | Checked by |
|---|---|---|
| **One height every 2.5 m** | IGN's LiDAR ground really has one every 0.5 m. The parcel (up to 120 m wide) is asked again at 0.5 m and laid into the ground as a *patch*; its outer row takes the heights of the coarse ground, so nothing opens at the seam. Measured on 29 December against the 2.5 m ground: 5 % of points are off by more than 1.3 m at Montmartre, 0.6 m at Belleville, 0.2 m at butte Sainte-Anne; up to 4 m beside a retaining wall. When IGN does not answer: the 2.5 m ground, and the panel says which one it is | seam continuous; request compared with IGN on three slopes |
| **Bank reaching the other arm of a U** | Distances follow the parcel instead of flying over its neighbour: straight where the way is clear, else round the parcel's inward corners. The platform keeps only the pieces the building touches | U, L, courtyard and convex shapes; volumes against exact ones |
| **Two variants, one level** | Each variant has its own finished level, kept with the other variant. « Au milieu » follows the one being drawn. The comparison shows each half with its own ground | switch, undo, save and open again |
| **Settings not saved** | New part « terrain » of the project: way, level rule, margin, banks. An older Polis keeps it as it came. On opening, a saved level is never moved without a word | save, open, damaged data, older file |
| **Plan, sun, trees, analyses and DXF read the natural ground** | One type of ground for all: IGN's grid with patches on top. The finished ground is the same thing with one patch more, valid on the parcel only. Each part is handed the natural or the finished one according to section 5 | a test for each: same result as before without earthworks, right one with them |
| **Not tried on the table** | Cannot be solved from here. Tried at 1920 × 1080 with simulated fingers, two at once, and a processor slowed four times; a short list of what to try on the real table is below | – |

Kept as they are, on purpose: site analyses that describe the place before the project (slopes, streets, trees recorded) read the natural ground; no height for a PLU rule is chosen.
Volumes of earth stay for comparing positions, not for a quote: no foundations, no swelling, no soil type.

**Order.** 1 patches and fine ground · 2 distances inside the parcel · 3 levels of the variants and saving · 4 plan, trees, contour lines, maquette, DXF · 5 sun, façades, views, water · 6 review by another agent, then the whole test suite and the browser.

**The sun, which was the large one.** Its engine notes once what stands around, then redoes only the project. The parcel's own ground leaves those notes: it is tested apart, natural for « sans le projet » and « état actuel », finished for « avec le projet ».
Ground cells whose height did not change keep their notes; only the others are traced again. Without earthworks nothing changes, neither figures nor time.
Façades, views, trees seen, shaded walk and « et si » share one model of what stands around, which does the same. Water adds what is dug or filled to its own 2 m survey. Wind only places its arrows on the finished ground.

**Measured** (12 rue Cortot, 80 × 185 cells of 0.5 m, 1920 × 1080, in a hidden browser): 6 ms to work the ground at each step of the hand; 22 ms with the processor slowed four times, and then about 70 ms to the next picture.
The sun map redrawn during a drag with earthworks: about 28 ms for a day, 82 ms for a season (3 and 8 ms without).

**Review** by an independent agent (29 December): 12 findings, all corrected. The main ones: a ground setting changed while « Parcelle vide » was shown did not reach the calculations; a pinned point kept its old altitude; a parcel side bent by a few centimetres cut the bank.

**To try on the table:** slide a building with one finger while another person turns the view; type a level with the on-screen keyboard; read the tip near the finger; watch whether the ground follows without jerks with the section open.
