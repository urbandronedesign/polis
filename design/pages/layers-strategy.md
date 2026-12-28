# Layers: one strategy for every view

27 December 2026. Steps 1 and 2 are built, the rest is a plan. How data look stays in [`data-representation.md`](data-representation.md), the page layout in [`workflow-ux.md`](workflow-ux.md), the order of all work in [`plan-next.md`](../archive/plan-next.md).

**In short.** Polis draws the same site in five places, each with its own code. Keep the drawing code, but give every layer one identity card. A student then starts from a question, not from a list, and carries the same layer from the map to the plan and the board, with the same colours and legend. Add few new layers: monuments first. The students' own observations come before ground cover. The school works in Paris and Nantes only.

## 1. What exists today

**Same** = same data, colours and legend as the map. **Other** = the subject is there, drawn by other code. **–** = absent.

| Layers | Plan | 3D | Section | Boards | DXF | Source and licence | Covers | Date | Precision |
|---|---|---|---|---|---|---|---|---|---|
| Zoning, prescriptions, public-utility servitudes | – | – | – | Same | – | IGN, GPU · LO | Where the PLU is published | Date of each act | Legal drawing; asked for the parcel only, except zoning |
| Heights on the plan, protections (Paris) | – | – | – | Same | – | GPU; Ville de Paris · ODbL | Heights: GPU; rest: Paris | Act | To confirm |
| Colour lines ("filets") | Other | – | – | Same, on the zoning board | – | Ville de Paris · ODbL | Paris | Act | To confirm |
| Flood, groundwater, quarries, clay | – | – | – | Same | – | Géorisques; Ville de Paris · ODbL | Uneven; clay excludes Paris | 2011 to 2026 | District |
| Polluted ground, classified sites | – | – | – | Same | – | Géorisques · licence "à confirmer" | France | At reading | Point or plot |
| Stops, lines, frequency | – | Other | – | Same | – | IDFM · LO, ODbL; else OSM · ODbL | France; frequency: Île-de-France | At reading | Stop |
| Walking time to transport | – | Other | – | Same | – | IGN · LO | France | At reading | About 1 min |
| Cycling | – | – | – | Same | – | OSM · ODbL | France, uneven | At reading | Street |
| Trees and species | Same | Same | Same | Same; also by height | – | City registers, OSM · ODbL or LO | Public trees | City updates | About 1 m |
| Contours | Other | Other | Same | Same | Other | IGN LiDAR HD or RGE ALTI · LO | France | Survey | 1 value every 5 m |
| Trees seen from the air, green spaces | – | Other | – | Same | – | IGN · LO; OSM · ODbL | France | Survey | 0.5 m; plot |
| Road noise | – | – | – | Same | – | DRIEAT, Cerema · LO | Large roads | 2022 maps | Calculated bands |
| NO₂ | – | – | – | Same | – | Airparif · ODbL | Île-de-France | Yearly mean | Street |
| Buildings: solids, uses, heights, ages, density | Other (solids) | Other (volumes) | Other (heights) | Same | Other | IGN BD TOPO · LO | France | At reading | Building; ages approximate |
| Roof slopes | Lines | Shape | Shape | – | – | IGN LiDAR HD · LO | Where flown | Survey | "Non déterminé" where doubtful |
| Streets and widths | Other | Other | Other | Same | – | IGN BD TOPO · LO | France | At reading | Carriageway, not façade to façade |
| Population, six maps | – | – | – | Same | – | INSEE Filosofi · LO | France, partly | **2015** | 200 m square |
| Sun, wind, slope | – | Other | – | – | – | Polis; Météo-France, Open-Meteo | France | 5 years of weather | Station or model |

Outside the map's list:

| Item | Shows in | Missing from |
|---|---|---|
| Simulations: sun hours, sky, radiation, comfort | 3D | Map (right), plan, boards |
| Old maps and photos ("Passé") | Map background | Boards, side by side |
| Student's volume | Plan, 3D, section, DXF | Site map |
| Rhino, Blender models | Plan (outline), 3D, section | DXF, `.polis` file |
| Gaussian splat (being built) | 3D | Must stay out of measured drawings |
| Google 3D | Its own view | Everything else, by its terms |
| Observations, photos, notes | **Nowhere** | Everywhere: the largest gap |

**Three findings.** The PLU stopped at the map: since step 2 it has its boards. Trees are the only subject drawn alike in four places, because one module holds their style: that is the model to copy. INSEE figures are eleven years old, while 2021 squares are published.

## 2. One card per layer

| On the card | Why |
|---|---|
| Name, theme, **question it answers** | Lets the student choose |
| Shape, useful scales, distance loaded | A 200 m square says nothing at 1:200 |
| Source, date, licence, precision | Printed wherever the layer goes |
| State: loading, *non récupéré*, *non couvert*, *rien ici* | Never confused, in any view |
| Where it can go: map, plan, 3D, section, board, DXF | *same*, *other*, *could*, **no** |
| Colours and legend, once | Same meaning everywhere |
| Weight: light, medium, heavy | Limits (§6) |

**Closest scale.** Our professional judgement, not a limit set by the producers. The boards refuse a closer one, and print it.

| From | Layers |
|---|---|
| 1:200 | Filets, heights on the plan, trees, sun, wind and slope |
| 1:500 | Zones, prescriptions, servitudes, Paris protections, contours, buildings, streets, roofs, vegetation from the air |
| 1:1000 | Stops, cycling, green spaces, ages and uses |
| 1:2000 | Polluted ground, classified sites, noise, NO₂, density, flood plan |
| 1:5000 | Flood hazard, quarries, population, walking time |
| 1:25,000 | Groundwater, clay. No sheet goes that far: printed at 1:10,000 only, marked "Donnée agrandie" |

**Licences.** Written only when read at the source. "À confirmer": polluted ground, classified sites, flood hazard. Trees: mixed, by city.

**Carrying a layer.** "Mettre sur le plan" and "Mettre en planche" sit in the layer's legend and appear only where the card allows. The other view receives the shapes already loaded, not a new request. If a view must simplify, it says so.

**"No" matters most.** Population, clay, NO₂, groundwater, density, flood hazard, quarries, polluted ground, classified sites and noise never go on the plan of one parcel. A section shows only what has a height; filets and heights of the plan only once their rule is confirmed.

**A licence travels with the data.** A picture needs its credit. A file of ODbL data (DXF, GeoJSON) must also stay under ODbL, and say so.

## 3. Eight families

| Family | Look | Rule |
|---|---|---|
| **Official** | Full line, name of the act | PLU: nothing is coloured as a rule without its source; unconfirmed keeps "?" |
| **Measured** | Filled | Date and precision |
| **Model or statistics of a producer** (INSEE, noise, NO₂, walking time) | Name of the producer, year | Never "measured", never "calculated by Polis" |
| **Contributed** (OpenStreetMap) | "© contributeurs OpenStreetMap" | Never "official"; what is missing is not absent |
| **Calculated by Polis** | "Calcul" or "Simulation" in the title | Assumptions one click away |
| **Drawn by the student** | One ink of its own, numbered | Polis never writes in it. Photos: position data removed on export, faces and plates blurred by the student |
| **Imported** (GeoJSON, DXF, georeferenced image, model, splat) | File name as source, "importé" | Placed by the student. Never presented as official. A splat is an image, not a measurement |
| **Look only** (Google) | Its own view | Never mixed, traced, measured, exported, or shown beside another map |

## 4. Use

**Start from a question** (built). Each has at most one coloured surface and one line saying what the map does *not* tell.

| Question | Layers | Said limit |
|---|---|---|
| Que dit le PLU ? | Heights on the plan, zoning, servitudes, prescriptions; in Paris filets and protections | Written rules are read in Règles |
| Qu'est-ce qui fait de l'ombre ? | Heights, trees, sun path | Hour by hour is in Volume |
| Comment vient-on ici ? | Stops, cycling, streets | Nobody counted pedestrians |
| D'où peut venir l'eau ? | Flood plan, contours | Groundwater has its own map, at 1:25,000 |
| Où sont les arbres et les jardins ? | Green spaces, trees | Private trees missing |
| Qu'est-ce qui fait du bruit ? | Road noise, stops | Roads only, calculated |
| De quand date le quartier ? | Building ages | Share of buildings without a date |
| Comment le quartier est-il bâti ? | Solids and voids, streets | No façade, no material |
| Qui habite autour ? | Population | 200 m, 2015 |

"Quels monuments autour ?" waits for the monuments layer: today Polis knows only the perimeters that touch the parcel. After a choice, the themes fold into one line, the coloured layer's legend comes first and the key facts fold into a button.

"Qui passe ici ?" became "Comment vient-on ici ?": no open source counts passers-by in most places. That question belongs to the site visit.

| Subject | Decision |
|---|---|
| **Surfaces** | One at a time, everywhere |
| **Order** | Automatic: surface, lines, parcel, points, names. No manual order: it would let a surface hide the parcel or a name |
| **Opacity** | Two strengths, 80 % and 100 %. **No paler choice:** at 65 %, more than 20 class and background pairs take another class's colour (tested) |
| **Compare two dates** | First, one button held down: "avant", released: "après". Good for old photos and ground cover. A sliding curtain later: it needs a second map |
| **Compare two subjects** | Surface with lines over it. Two surfaces: two boards side by side, same scale |
| **Filter** | Click a class: the others fade. Exists for trees; extend to building ages and uses |
| **A click says** | Value, unit, source, date, precision; then "à la parcelle", "au secteur" or "à la commune" |
| **Saving** | On this computer (built). At the next opening: "Couches reprises", with "Couches de départ" to reset. Then in the `.polis` file: names of layers, strength, never the data |
| **Giving to a class** | The teacher's set travels as a small `.polis` file with a name and an instruction. It opens beside the student's work and replaces nothing |

**Words on a board.** Names are 10.4 pt at A3 and 18 pt at A1 (tree codes 6 pt, or no two would fit). Prescriptions are numbered, the
one on the parcel first; a height is not repeated within 22 mm (A4 value, times the sheet factor); a name without room is counted in the
notes. A source drawn larger than it is made for says "Donnée agrandie" under the title.

## 5. New layers

Tested on 27 December near a central point of Paris and of Nantes; also Aurillac for energy labels. "Live" = read directly by the browser, no key.

### Worth adding, in order

| | Layer | What it teaches | Proof | Traps | Map / plan / 3D |
|---|---|---|---|---|---|
| **1** | **Monuments and their perimeters**, by name | Who must be consulted, and why | [GPU servitudes](https://apicarto.ign.fr/api/gpu/assiette-sup-s) AC1 around the site: 99 in Paris, 0.3 s. [Ministry list](https://tabular-api.data.gouv.fr/api/resources/3a52af4a-f9da-4dcc-8110-b07774dfb3bc/data/): 130 for Nantes, LO | Some monuments have no coordinates. Perimeter only from the GPU. "Covisibilité" is the ABF's judgement | Outlines and names / outline / none |
| **2** | **What covers the ground, "prédit"** (IGN CoSIA): built, sealed, permeable, grass, trees, water | Permeability, heat, open ground: the base of any ground-floor project | [Géoplateforme WMS](https://data.geopf.fr/wms-r/wms), `IGNF_COSIA_2024-2026`. 600 m square: Paris 3.3 s, Nantes 0.7 s, 0.35 MB. All France, LO. 15 classes, three periods | Predicted by AI from photos: errors by class. A crown hides the ground below. "Permeable" is a look, not a test | Surface with shares / ground tint / maquette ground |
| **3** | **Neighbouring buildings**: year, wall, roof only | Reading a street by its materials and ages | [BDNB](https://api.bdnb.io/v1/bdnb/donnees/batiment_groupe_complet/bbox), by rectangle: 10 buildings per page, 326 in 400 × 400 m of Paris. [DPE](https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/lines): 1,130 to 1,990 in 200 m of Paris, 757 in Aurillac. LO | BDNB: **10,000 requests a month for one address.** We do not know whether the school shares one: plan as if it does. 100 m around, answers kept and shared by the Polis server, requests counted. Year, wall and roof only: **owner fields are never requested**. Labels are per flat: show the spread and the count | Surface by age or wall / same / card on click |
| **4** | **Pavements** | Room for walking, terraces, trees | [Paris road plan](https://opendata.paris.fr/explore/dataset/plan-de-voirie-trottoirs-emprises/): 173 shapes in 300 m, 0.2 s, live | Paris only, ODbL; file of 10 December 2026, date of the survey itself not given. Elsewhere: measure on site | Surface / line, closest scale to be decided once the survey date is known / kerb |
| **5** | **Works around the site**: permits, demolitions | The city is changing; what replaces what | [Paris](https://opendata.paris.fr/explore/dataset/dossiers-recents-durbanisme/), ODbL: 47 in 300 m, updated the same day. [State list](https://tabular-api.data.gouv.fr/api/resources/65a9e264-7a20-46a9-9d98-66becb817bc3/data/), LO: Nantes 2,071 housing permits, 1,623 demolitions | Outside Paris, placed by cadastral number, often missing. Applicants' names removed. "Autorisations publiées", never "aucun permis" | Numbered points / outline of the plot / none |
| 6 | Active ground floors (OSM shops, cafés) | Life of the street | **Not proven today:** OpenStreetMap did not answer | Uneven; "not listed" is not "closed" | Points |
| 7 | Population 2021 instead of 2015 | Same maps, ten years nearer | Listed on data.gouv, LO, Parquet file; not opened | To prepare once; INSEE's hidden squares stay hidden | As today |
| 8 | Nature zones (ZNIEFF), water | Large landscape | IGN WFS, 14 zones around Nantes, 14 water surfaces | Rarely touches a city plot | Lines |
| 9 | Cool places, counts | Summer routes, real use | Nantes 268 cool places, LO; Paris, Rennes, Toulouse counts | One city each | Points |
| 10 | Local climate zones (Cerema, LO) | Shape of a district and its heat | 93 urban areas, 2022. Nantes 220 MB, Paris 457 MB | Needs one preparation per city. **A type of district, never a temperature** | Surface, from 1:10,000; no plan, no 3D |

Already in Polis, to improve only: walking distances, cycling, noise, flooding.

### Refused

| Layer | Why |
|---|---|
| Land prices by address | Not a design input here; could identify a sale |
| Company register as "shops" | 6,930 around one Paris point: registered offices and private persons, not shop windows |
| Plant and animal sightings as "biodiversity" | They show where people looked. A link is enough |
| Heat colours at the scale of a plot | No open source measures it |
| Income beside one building | Labels people. The district map stays, in neutral words |
| Vacant sites (Cartofriches) as opportunities | Many are "potential", unverified. Later, as a list with status |
| Railway noise | The national service returned an error. Try again; until then, the noise legend must say "routes seulement" |
| Any single score | It hides the item that matters |

## 6. Speed and touch

Budgets for a PC with built-in Iris Xe graphics. They are targets, to be measured on a quiet PC.

| Subject | Limit |
|---|---|
| Layers at once | 1 surface, 1 set of stops, 6 in all. At the seventh, Polis asks which to remove |
| Heavy layers (roofs, trees from the air) | One at a time, only on request, never in a question set |
| Shapes drawn | 5,000 per layer; beyond, by zoom |
| First answer | Under 2 s, or "Chargement…" with its name; each layer appears alone |
| Several views | Site map hidden: it stops drawing. Two maps only while comparing |
| Kept | Answers by map square, oldest removed first; never a failure (phase 1 of the next plan) |
| Limits of others | BDNB counted; OpenStreetMap one request at a time |

**The 85-inch table, two people face to face, one view.** One view means one set of layers: there is no "my layer, your layer". What changes for the table:

- the question list exists twice, one on each long side, each readable from its side; both show the same choice;
- a reading card turns with one button, never by itself;
- map names keep one direction. This is a real cost for the person opposite: large codes and symbols, detail in the card;
- touch targets of 24 mm, or 33 px at 150 %. Question rows are 30 px today, so 22 mm: acceptable, to enlarge in step 7;
- "avant / après" held by one finger works from both sides; a curtain does not, because two hands pull it.

## 7. Steps

| | Step | Files | Risk | Test | Size |
|---|---|---|---|---|---|
| **1** | **Cards, questions, memory** (built) | `src/map-layers/catalog.ts`, `sets.ts`, `control.ts`, `render.ts` | A set that promises too much: each states its limit | Every layer has a card; every set exists in five towns | S |
| **2** | **PLU, trees and contours on boards**; "Mettre en planche" (built) | `map-layers/boards.ts`, `context/sheet.ts`, `view.ts` | An unconfirmed line printed as a rule: values of the plan carry "?", only confirmed rules carry a figure | Same data as the map; A4 and A3; grey print | M |
| **3** | **Observations and photos** as a layer | `site/notes.ts`, `project/file.ts` | Personal data | A note survives saving; no position left in an exported photo | M |
| **4** | **Monuments** | New file in `context/themes/` | A monument without coordinates read as absent | Names against the ministry's list | M |
| **5** | **What covers the ground**; hold for "avant" | New `context/themes/environnement/cover.ts` | AI prediction read as survey: "prédit" in the title | Shares checked by hand on two plots | M |
| **6** | **Neighbouring buildings, pavements, works** | New files in `context/themes/` | Names, quota | No owner field requested; quota counted | M each |
| **7** | **Sets in the `.polis` file, teacher's set, table** | `project/file.ts`, `map-layers/control.ts` | An old file must open | Old and damaged files | S |
| **8** | **Layers on the plan**, where the card allows | `volume/plan2d.ts`, `drawings.ts` | Clutter: one surface, others grey | Ruler check at 1:500 | M |
| **9** | **Imports** (GeoJSON, DXF, georeferenced image) | `src/import/` | Wrong coordinates | Known corner within 0.5 m | L |
| **10** | **Heat zones** (LCZ) | To prepare per city | Read as a temperature | Title says "type de quartier" | M |

**Must wait for the new layout:** a single legend for all views and the theme strip (its slice 3), layers on the plan (slices 5 and 6), shared views in Site (slice 7), the boards page (slice 8). The theme strip of that layout and the questions here do the same job: **keep one**. I would keep the questions, and let each open the matching section of the panel.

**If only one thing is done next: step 3.** The students' own observations have no place in Polis yet.
