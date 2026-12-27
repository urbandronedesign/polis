# Site analysis in 2D and 3D: the plan

Status: version 2, 27 December 2026, corrected after review by an architect-urban designer who did not write it.
For: the person who runs Polis, and whoever builds it.

## Goal

A student picks a parcel and makes a proper *analyse de site* before any project: relief, plots, morphology, public space, movement, uses, landscape, climate, history, rules, and what they saw on site. Everything is on the map and in 3D, and prints as board drawings. Each thing shown says where it comes from, its year, and how fine it really is.

## What already exists

- 29 printed maps in five themes; the PLU rules; climate, wind, history, risks.
- The 3D workshop: terrain, blocks, trees, live sun hours, transport lines, the Google view for looking.
- Built, not yet committed: maquette style, plan masse, section cut anywhere, removal of existing buildings.
- Under way: all information on the main map; Rhino and Blender models; measured roofs instead of flat blocks.

## Rules for showing data

1. **Height means height.** Buildings are never stretched to show a number, and no column stands among them.
2. **One area fill, one building colouring, plus lines and points.**
3. **Smooth only what is smooth:** NO₂, PM2.5, sun hours, vegetation height. Noise bands, INSEE squares, price sections and risk zones keep their real edges.
4. **Show the real grain.** Airparif's file is 6.25 m, its real detail 12.5 m.
5. **Small counts are hatched, not coloured.** Every median carries its number of sales.
6. **Four different states:** loading, not retrieved, not covered, nothing here.
7. **Single-hue scales, dark for more.** No rainbow, glowing spots, hexagons or overall site score.
8. **No air or noise value by floor.** The open models do not contain it.
9. **Nothing on Google's tiles.** Its terms bar it. That view stays for looking.
10. **Themes open one at a time, each with a question:** Où est la pente ? Où est le bruit ? The panel explains what the map shows.

## Scales

| Scale | Use |
|---|---|
| 1:200 | Parcel and section |
| 1:500 | Plan masse |
| 1:1000 | Îlot |
| 1:2000 | Quartier, long section |
| 1:5000 | Mobility, landscape, large structure |
| 1:10000 | City |

Each layer states the scales it is honest at: 200 m squares not finer than 1:5000, NO₂ not finer than 1:2000.

## The layers

"New" means a loader to write. The new sources answered in a live test on 27 December 2026.

| Theme | Layer | Form | Source and year | Limit to state |
|---|---|---|---|---|
| Relief | Contours, spot levels, slope classes, low points, flow direction, sections | Lines, points, classes | IGN LiDAR HD | Ground rebuilt under buildings |
| Plots | All cadastral limits, width and depth, party walls | Lines, figures | Cadastre | Not a boundary survey |
| Morphology | Alignment, setbacks, street width to building height, gaps, courtyards, corners | Lines, figures | Calculated from BD TOPO | |
| Morphology | Density by îlot (defined below) | Block fill and figures | Calculated | Describes the fabric, is not a rule |
| Buildings | Height, storeys, age, homes, roofs | Building colour, 3D | IGN BD TOPO, LiDAR | Age known for 255 of 357 buildings near the Paris test site; materials are "déclarés, non vérifiés" |
| Public space | Width between façades, pavements, squares, surface, benches | Lines, figures | IGN, OSM (**new**); APUR pavements, slow, to store once | |
| Movement | Lines, stops, walking times | Lines, points | IDFM, OSM, IGN | No cycling isochrone |
| Movement | Entries per day at stations | Proportional circles | IDFM Q2 2026, SNCF 2025 (**new**) | |
| Movement | Bikes and cars counted; speed, one-way, cycle lanes | Counted streets only; lines | Paris 2026, OSM (**new**) | Uncounted streets stay blank |
| Uses | Ground-floor activity, vacant shops, schools, health, culture | Base of façades, named points | OSM (**new**) | Volunteers' survey: "non renseigné", never "aucun" |
| People | Residents | 200 m squares; IRIS | INSEE 2015; census 2023 (**new**) | Two dates, two grains |
| Landscape | Trees, canopy, parks, water, landmarks, green continuity | Objects, surface | City data, LiDAR, OSM | |
| Climate | Sun on ground, then roofs and façades | Surface | Calculated | |
| Climate | Wind rose, seasons | Beside the map, never arrows in streets | Météo-France, NASA | Not measured in the street |
| Climate | Day and night heat hazard by block | Block fill | Institut Paris Region 2022; Grand Lyon; Cerema elsewhere (**new**) | A hazard class, not a temperature |
| Air | NO₂, PM2.5 | Smooth surface | Airparif 2025 (PM2.5 **new**); Lyon, Nantes after a licence check | Yearly mean |
| Noise | Road; rail | Bands | DRIEAT 2022; Cerema (rail **new**) | Outdoor model; RATP layer currently empty |
| Risks | Flood, quarries, clay | Zones | Existing loaders | Géorisques is closed at the moment |
| History | Cassini, aerial photos from 1950, building age | Map under the present one | IGN | |
| Rules | PLU zone, prescriptions, SUP, heritage perimeters | Zones, each with its link | IGN GPU | No official source: "non déterminé" |
| Prices | Sale price of homes per m² | Cadastral section | DVF medians (**new**) | See below |
| Field survey | Photos, views, sounds, uses by hour, sketch lines | Hand-drawn style, marked "observation" | The student | |

### Density, defined

Per **îlot**, the block bounded by streets:

- **Ground cover (CES)** = footprint ÷ îlot area.
- **Built intensity** = sum of footprint × storeys ÷ îlot area.
- **Open space** = 1 − CES, public and private shown apart.
- **Mean storeys.**

Net means private parcels only; gross includes streets to their centre line. The drawing always says which. An îlot with unknown storeys is hatched, with the share missing. Parcel figures stay separate. Residents per hectare is another layer.

The page says: "Le COS a été supprimé des PLU par la loi ALUR (2014) ; ce chiffre décrit le tissu, ce n'est pas une règle." The present map "Densité bâtie" becomes "Emprise bâtie par carré", which is what it shows.

### Prices

**There is no honest land-price map for Paris.** The 11th arrondissement had five bare-land sales in five years, from 3,000 € to 5.6 M€. Polis shows the **sale price of homes per m²** and calls it that.

- Median by cadastral section with its number of sales; hatched under 11 sales.
- Around the parcel: one median, the radius widened until 11 sales are found (24 within 100 m in Paris, 5 in Lyon 3e).
- No price on a named address: DVF's rules bar making people identifiable. Alsace and Moselle are not in DVF.

### What we do not have

Real rents by street, pedestrian counts, residents per building, courtyard noise, street temperatures, trustworthy façade materials. Polis says so. These make good fieldwork, and the field survey is where students record it.

## How it is built

One registry describes every layer once: loader, classes, colours, grain, honest scales, source, year, state. The main map, the 3D scene, the section, the plan masse and the printed sheets all read it, so a layer cannot say two different things in two places.

On the current laptop, a 2 km test with 6,685 buildings and a draped layer drew in about 9 ms a frame.

## Order of work

Each step ends with one thing a studio can use, a test in the real app in Paris and Lyon, and a review by a specialist who did not build it.

| Step | Work | Studio output | Reviewer |
|---|---|---|---|
| 0 | Maquette, plan masse, section, building removal, model import, roofs | Plan masse and section at 1:500 | Architect; WebGL engineer; file security |
| 1 | Existing information on the main map, linked to the panel | One readable site map per theme | Cartographer |
| 2 | Relief: spot levels, slope classes, low points, two crossed sections, long section on wider ground | Relief board, long section at 1:2000 | Architect, on a Lyon slope (Croix-Rousse or Fourvière) |
| 3 | Field survey and a first synthesis sheet | Student's own synthesis at 1:2000 | Studio teacher |
| 4 | Plots, morphology, density | Îlot board at 1:1000 | Urban designer |
| 5 | Registry shared with the 3D, layers on the 3D ground, sun on façades | 3D views by theme | WebGL engineer; building physicist |
| 6 | New sources: heat blocks and ground floors first, then PM2.5, stations, street details, prices last | Uses and comfort boards | Data specialist, against each source's own site |
| 7 | 1 km neighbourhood; comparison of variants | Neighbourhood maquette | WebGL engineer; urban designer |

## Decisions for the user

1. Minimum number of sales before a price is coloured: 11 proposed.
2. Layers shown when a parcel opens: relief, parcel limits, buildings, trees, transport and the PLU zone proposed.
3. Whether to import INSEE's newer 200 m squares by hand, since their site refuses automatic download.
