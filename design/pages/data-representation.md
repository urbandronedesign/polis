# How data are drawn: one rule set for every view

Overrides [`MASTER.md`](../MASTER.md) for marks that carry data: main map (`src/map-layers`), 2D plan, 3D maquette, sheets
(plan masse, section, 1:200 to 1:1000) and right panel. Figures below come from Paris 11e, 93 rue Sedaine, 27 December 2026.

## 0. Rules for all data
1. **Same thing, same look, everywhere and in the legend.** Colours and symbols come from one module per subject, never typed again in a view.
2. **Colour follows the entity, never its rank** in this site or this view. Two sites can then be compared.
3. **At most 8 classes, then "Autres".** Ordered values: one hue, pale to dark. No rainbow. Categories: checked with the dataviz validator, all pairs.
4. **Colour is never alone.** Shape, code or label says the same thing; every sheet must read in black and white.
5. **One coloured surface at a time** on the main map. Lines, points and outlines may be added.
6. **Four answers stay different** (MASTER §5): *non récupéré* (dashed amber block, Réessayer) · *non couvert* (plain box, says where it stops) ·
   *rien ici* (plain sentence) · *non renseigné* for one item (its own symbol, its own legend row with its count).
7. **Measured and estimated never look alike.** Filled = measured, empty = estimated, on every view. An unknown value is written, never drawn as a typical one.
8. **Legends count.** Each row: symbol as drawn · name · count in what is loaded. Classes with 0 are left out, except on ordered scales. Source and date below.
9. **Ink on the main map is fixed** (the basemap is light in both themes). The plan and the panel use the dark steps in dark theme. Paper is always light.
10. A symbol under 7 px of radius on screen, or 1.2 mm on paper, loses its detail: draw the point only.

## 1. Trees (`src/map-layers/tree-style.ts`)
871 trees and 57 genera within 400 m: a colour per species cannot be read. Four channels, each with one meaning:

| Channel | Says | Values |
|---|---|---|
| Colour | Group of genera | 8 hues + grey "Autres essences" + white with ink ring "Essence non renseignée" |
| Outline of the crown | Foliage | ring = caduc · double ring = persistant · 12-point star = conifère · star with an inner ring = conifère caduc, bare in winter (mélèze, métaséquoia, cyprès chauve) · 7 rays = palmier · thin full ring with "?" = non renseigné |
| Fill of the crown | Did a source give the crown size? | 35 % veil and full line (paper 0.25 mm) = *donnée par la source* (Nantes: *estimée par la ville*) · empty and thin line (screen 0.8 px at 60 %, paper 0.18 mm) = *estimée* here. In words: `≈ 6 m, estimée (le plus souvent 4 à 7 m)`, never a decimal |
| Code | Species | `Pla.his`, `Til.` (genus only), `Pru.sert`, `Pru.serr`, `Pru.sero` (serrulata, serrula, serotina: a fixed longer code where species share their first letters, table `FIXED` in `tree-style.ts`); unknown = white trunk, no code |

| Group | Light | Dark |
|---|---|---|
| Platanes | `#316010` | `#4f7a10` |
| Tilleuls | `#ac7d1b` | `#c08c20` |
| Érables | `#8d78f5` | `#a47cf9` |
| Marronniers | `#8a4a71` | `#9f4b73` |
| Cerisiers, poiriers, pommiers et proches | `#f85581` | `#f0527c` |
| Chênes, charmes, bouleaux, noyers et proches | `#224aa9` | `#076fb8` |
| Sophoras, robiniers, féviers et proches | `#692af5` | `#6246fc` |
| Conifères | `#129fb2` | `#10a6b8` |
| Autres essences | `#77705f` | `#a79f89` |

- **Trunk:** a dot in the group colour at the surveyed position, always drawn. It is the only certain place.
- **Crown:** true scale. Estimated radius only when a height or a girth is known, by one shared formula, said in the legend. Neither known: trunk only, no crown.
  The formula is `crownOf` in `src/data/trees/crown.ts`, and the only one.
- **Height** is a number (card, table, section), not a colour here. Some cities publish classes: write `6 à 10 m` as published, never its middle.
  In section, a class is drawn to its lower limit in full line and to its upper limit in broken line.
- **Codes** are made once from all trees of the site (`plantingCodes`), so they do not change with zoom or sheet; the table makes them the same from one site to the next.
- **Remarkable tree:** 1.6 × line width and its full name.

| Place | Trunk and crown | Label | Interaction |
|---|---|---|---|
| Main map | Trunk 3.4 px from zoom 17, down to 1.9 px at zoom 14. Crown outline from zoom 17 | Code from zoom 18.5, hidden when no room | Hover: name, Latin name, height, girth, foliage, source. Click a legend row (group or species): those trees keep their colour, the others go to 25 %. Click again or Échap: all |
| 2D plan | Same, crown from 7 px | Code from 20 px of radius | Same card, same legend click |
| 3D maquette | Default: every crown card green (`CARD.tree`), a model has no categories. "Essences" on: crown in the group colour; estimated = 45 % opacity. Conifers are cones, others round | Name of the pointed tree only | Hover, legend click |
| Plan masse 1:200 | Crown line as above; trunk at its true diameter when the girth is known (0.4 mm at least), else 0.6 mm | One code per row of the same species (neighbours under 12 m apart, a straight gap bridged up to 26 m; two rows on one median: two codes; a grove: one): a 0.13 mm line joins the trunks, never crosses a carriageway, goes round trunks of other species, ends at the code and number `Pla.his × 14`. 2.2 mm | – |
| Plan masse 1:500 | Same, trunk 0.6 mm | Same, 1.75 mm | – |
| 1:1000 | Crowns of 2 mm and more in one mass per group (edge 0.13 mm, tone 38 % of the group colour, 80 % opaque; in one ink a grey lighter than the shadow), trunk 0.6 mm; smaller ones: trunk only. Smaller scales would only have trunks: the data stops at 400 m, so 1:2000 is not offered | Same, 1.6 mm. A code without room is counted in the key, never dropped in silence | – |
| Section | Silhouette at true height, outline in the group colour, 20 % fill if given. A tree before the line is kept when the cut crosses its crown. Height unknown: trunk mark on the ground and `h ?` | Code and height above the crown, if room | – |
| Right panel | – | Table: symbol · code · name · *Latin name* · count · height range; groups in the fixed order | Row click = legend click |

**Black and white:** codes and outlines carry everything; print the group colour as its own grey, never as a hatch. Option "Une seule encre": all in black and greys.
**Sheet legend:** groups present, then title "Arbres existants", foliage outlines present, then "couronne donnée / estimée", then the list of codes (up to 24 species, then "et n autres essences").
**Missing:** species unknown = white trunk, `?`, own row. No species at all around the site (Dijon): codes are off, the legend is one row with one sentence, so the drawing stays calm.
Seen by LiDAR only: "sommet de végétation vu par le LiDAR", never called a tree, counted in its own row; workshop only, and only for a real summit outside every known crown. Inventory not covering part of the site = that part is named, not left blank.
Always said under the legend: *Arbres privés : presque jamais recensés. Un vide sur la carte ne veut pas dire « pas d’arbre ».*
**Doubtful** (*Vides selon la ville, à vérifier*): the register names a species and says "sans arbre" (Lyon), or OpenStreetMap shows a tree on a stump or an empty pit of the register: white ring, no crown, own row, out of every count and of the simulations. The card says why, with the day of the city's survey. A tree of OpenStreetMap is left out only when the city dates its end after the last edit of the map: a survey alone proves nothing, pits are replanted.
**Girth:** worked out from a diameter (Nantes, Strasbourg): said, *calculé d’après le diamètre*.
**Root zone** (option): dashed circle, twelve trunk diameters, 15 m at most, none for a coppiced tree; always with *En ville, les racines suivent la fosse et le sol, pas un cercle.*
**Felled:** a stump or empty pit of a register removes the OpenStreetMap-only tree within 3 m; the number is said with the sources.
**Winter** (15 November to 31 March): deciduous = branches, trunk shadow; unknown foliage = pale see-through crown, lighter shadow, said in the note; evergreen = as in summer.
**Word:** "essence" everywhere, never "espèce".

## 2. Roofs (`Roof`, `src/volume/lod2.ts`)
| Channel | Says |
|---|---|
| Lines | Ridges 0.35 mm, hips and valleys 0.18 mm, gutters 0.25 mm |
| Arrow, pointing down the slope | Orientation, with the slope beside it: `35°`. One per face over 20 m² |
| Colour, on request, one at a time | **Slope**: one hue, 5 steps `#84b9f3 #519ced #2370cd #1757ac #0e3d7e` for under 5°, 5–15, 15–30, 30–45, 45° and more. **Or height** of the ridge: the classes and colours of "Hauteurs du bâti" |
| Broken outline, pale fill, `toit ?` | `inconnu` or method `bloc`: drawn flat because unknown. Never the look of a true flat roof (solid outline, `plat`) |

Shape (deux pans, croupe, mansarde…) is a **word** in the card and the table: the lines already draw it. Orientation has no colour: a ring of hues is a rainbow.
Main map: "Toits" as a surface by slope, arrows from zoom 18. Plan: lines always, arrows from 1:500. Maquette: true geometry, colour only on request.
Section: slope written on the cut face. Always say the share of roofs measured.

## 3. City data (Nantes and next cities)
- A city layer takes **the look of the national or Paris layer of the same subject**. It gets a new look only for a new subject.
- One list entry per subject, not per city: "Arbres", not "Arbres de Nantes". The source line and the credit change with the place.
- Classes keep the same limits in every city. If a city publishes other classes, show its own words in quotes and grey, not a forced match.
- PLU texts: quoted as published, `#a8003c` outline, "à vérifier" (as `plu.ts`).
- **Heights written on the plan (Nantes Métropole).** Two heights can apply to one parcel: the line along the street
  (construction sur rue, règlement p. 18, 21, 36) and the block. Both are always said, street first, with the length of the line on the
  parcel. A line counts when it runs within 2 m of the parcel; under 4.5 m of contact it is named apart ("peut être celle du voisin").
  One function (`lengthBeside`) and one text (`planFacts`) serve the panel, the map, the board and the brief review. The city's data
  replace the national type 39 there. UMb: the overall maximum and the average are both written.
- **Line of a height:** wider and darker with each level, a tick where the height changes, metric heights dashed. Above R+5 the tones
  are close in grey print: the written height decides, not the tone.
- **Heights in Paris:** the filet with its full text, the ECM height when the city gives one (0 = not indicated, never "0 m").
- **Protections in Paris:** each kind has its own line, so that they stay apart in grey (`lineOf`).
- Subject without counterpart elsewhere: *non couvert*, with the city it stops at.

## 4. Simulations over time (`src/simulation`)
| Map | Kind of value | Scale |
|---|---|---|
| Soleil d'un jour, d'une saison (h) | ordered from 0 | one hue, pale to dark; **0 h** is a class of its own |
| Ciel visible (%) | ordered from 0 | one hue, 5 steps |
| Rayonnement (kWh/m²) | ordered from 0 | one hue, 6 steps, limits fixed by period |
| Ressenti (UTCI, °C) | around comfort | two hues and a neutral grey for "sans stress"; official UTCI limits and words. A class may be cut in two or three (32, 35, 38 °C) when a whole site falls in one: the official word stays on each part |

- **Limits never move while time plays**, nor between before and after the project: otherwise colours cannot be compared.
- Date, hour (heure légale) and period are in the legend strip under the views, which stay free (MASTER). One date and hour bar drives all views.
  An exported picture carries them in its caption, **with the colour key**: without it the colours mean nothing.
- Difference with / without project: hours, sky and radiation can only go down, so grey "sans changement" then one hue (violet).
  Felt temperature goes both ways: two hues around the grey (orange = warmer). Never the colours of the value itself.
- Discrete cells, no smoothing between them. Point: value, unit, hour. Trees counted or not is said in the legend.
- Computed, not measured: "Simulation" stays in the title. A missing input (weather, relief) is named; the map it would falsify is not drawn.
- `prefers-reduced-motion`: no automatic play; when pressed, whole hours or months only.
- Main map: none of these. They need the workshop's volumes.

## 5. Main map: surfaces, lines and words (`src/map-layers`, `src/map/map.ts`)
**Default layers:** parcel, zoning, filets (Paris), nearby stops, trees. No surface.

- **Surfaces:** opacity 0.8, or 1 on request ("Pleines"); nothing paler, see [`layers-strategy.md`](layers-strategy.md) §4. While a coloured one is on, the background is grey (saturation -1) and paler: `raster-brightness-min` 0.4 on the plan,
  0.8 on the aerial photo. The same grey is used whenever a PLU layer or a question is on: the plan's pinks and mauves read as zones. It comes back with the last of them. Reason: at 0.62 on a coloured plan, a class could look like its neighbour in the legend. `truth.test.ts` checks this for every class.
- **Parcel:** 3.5 px line, 8 px halo.
- **Prescription:** `#a8003c`, solid. **Servitude:** ink, long dashes (9-4), 1.4 px. **Zone limit:** ink dash-dot with its plate. None of them uses a colour of a noise class or of a metro line.
- **Filet (Paris):** always solid `#a8003c` here; the official pattern is in words ("Filet noir" on the street side, the motif in the legend, the heights in the card). A drawn pattern that differs from the plan's would be a false quote. Checked on 27/12/2026 against the City's own « plan détaillé » (service `DU_PLUb_PlanDetaille`, layers 84 to 135, read on regles-urbanisme.paris.fr): in widths of the line, « tireté court » is 1 on, 0.33 off; « tireté long » 2 on, 0.67 off; « tireté mixte » 1.65, 0.5, 0.5, 0.5; « hachure » 0.33 on, 0.33 off, no wider than the line; « pointillé » round dots 1.1 wide every 1.5. The workshop's 2D plan has the six kinds but other proportions: its « tireté court » (2 on, 1.25 off) looks like the City's « tireté long ». Not copied here for that reason.
- **Prescriptions and servitudes** are asked for the studied parcel only. Anywhere else the card says "Prescriptions connues pour la parcelle étudiée seulement": no answer is not "none".
- **Protections (Paris):** one ink, five lines: dotted for greenery, solid for buildings, short dashes for reserved plots, dash-dot for sizes, long dashes for sectors. Short names on the map, full names in the legend and the card.
- **Heights on the plan:** areas and lines, both or neither. In Nantes one parcel touches "R+1+C" (area) and "R+3+C" (line, blue `#0f4a96`): the legend says both.
- **Act cited per item,** never the parcel's for all. The date comes from the act's identifier and reads "version du 16/06/2026"; "approuvé" only when the approval date is published. A servitude is its own act.
- **Slope:** one plane fitted within 30 m of the parcel, on the workshop's ground. Always "≈" and "en moyenne sur 60 m". No arrow and no direction when the plane explains half the relief or less.
- **Contours:** traced as in the workshop and the DXF, on one altitude every 5 m, 800 m square. The legend gives the interval, the range and which IGN source answered. One line in five is thick with its altitude; the others appear from zoom 15.5. With six levels or fewer all are thin (1.1 px), one altitude every 400 m. Under a building: dashed and pale, "sol déduit". Rings under 60 m, and under 150 m below a building, are left out: checked at 93 rue Sedaine, they are single low samples of IGN's grid.
- **Families:** maps of one subject are one entry with a selector (six INSEE maps, noise Lden / Ln).
- **By city:** a layer that cannot exist in a city is not listed (filets, protections of the Paris PLU, IDFM frequency, NO₂). One that exists elsewhere under another service stays and says *non couvert* (clay in Paris).
- **Nested shares:** the flood hazard and groundwater legends say that their shares overlap and do not add up.
- **Credits:** one line, each producer once, only those that answered. Stops: Île-de-France Mobilités or OpenStreetMap, never both.
- **Labels** of sun, wind and slope from zoom 17. Every mark obeys its `from`, "always" ones too.
- **A click never moves the map** to another view; only a row of the panel may, when its shape is out of sight. The map may slide a little to make room for the card.

## Extracts kept in the repository (`src/context/extracts`)
Paris and the 24 towns of Nantes Métropole, made by `scripts/city-extracts.mjs`, fetched only when a theme asks. Elsewhere the theme is not offered, or says why.

| File | Source, licence | What it holds |
|---|---|---|
| `prix.json` | DGFiP, DVF géolocalisées, delivery of October 2026, sales of 2023 to 2025; cadastre Etalab 01/09/2026. Licence Ouverte 2.0 and DGFiP's conditions (no finding people again) | Median €/m² and number of sales per section; under 11 sales, neither |
| `formes.json` | Cerema, zones climatiques locales, SPOT 2022, version of 10/12/2024. Licence Ouverte 2.0 | Class, mean height, built, sealed and planted share, outline to 6 m |
| `population-2021.json` | INSEE, Filosofi 2021, squares of 200 m, published 12/02/2026. Licence Ouverte 2.0 | The fields of the six population maps, and INSEE's flag of estimated values |
| `limites.json` | geo.api.gouv.fr (IGN) | Where the extracts stop |

- **Population:** 2021 when the whole view is inside the extract, else IGN's service, 2015. The year is in the subtitle, the notes and the reading; the two are never mixed in one map.
- **Urban form colours:** built dark brown, planted light green, sealed grey, water blue: checked for all pairs with the dataviz validator. Inside a family, hatching and the code on the map.
