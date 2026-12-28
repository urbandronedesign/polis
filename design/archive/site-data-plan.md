# Polis: site data, what is worth using

> **Update, 27 December 2026:** written assuming paid architectural work. Polis is for a **design school**, so
> Open-Meteo's free terms ("use in educational content") should fit; confirm with them if the school is private.
> Its heat figures for Paris remain too low (section 3). The risk and transport failures of step 1 are fixed.

*26 December 2026. Written from the position of a senior architect, Paris first.*

**How to read this.** **[T]** = I made a real request today and read the answer. **[R]** = only read about, not tested. Test points: Paris 11e (2.3790, 48.8590) and, where coverage matters, Bayonne (-1.475, 43.493). "Direct" = a browser may read it without the local proxy. Times are single requests, so orders of magnitude only.

## 1. Verdict

**Go**, for a short list. Most of what an architect needs at ESQ is free, official and needs no key. Three warnings come first:

1. **Two services were closed today.** Géorisques is deliberately shut on 24–28 December and 31 December–4 January; PVGIS until 3 or 4 January. Géorisques answers "OK" with a web page instead of data. From reading the code, Polis would then store "no risk" for 30 days. **Fix this before adding anything.**
2. **The climate source is not suitable, on two counts.** Open-Meteo's free service is [for non-commercial use only](https://open-meteo.com/en/terms), and it understates Paris heat badly (section 3).
3. **Trees are the largest gap in the sun map.** It ignores them, and the data exists.

**Add first:** (1) honest failures and risks, (2) measured climate from Météo-France, (3) trees in the sun map, (4) noise, (5) neighbouring buildings' age and construction.

## 2. What Polis already has

| Topic | Today | My opinion |
|---|---|---|
| Wind | Seasonal rose: Montsouris station in Paris, ERA5 model elsewhere | Good. Replace the model outside Paris (step 2) |
| Sun | Shadows and live sun-hours map on the ground | Good, but no trees or pitched roofs |
| Neighbours, terrain | BD TOPO; LiDAR HD, else RGE ALTI | Good |
| Zoning, prescriptions, SUP | Queried over the whole parcel | Good. **The abords of monuments (AC1) and sites (AC2) are already here [T]** |
| Paris PLU | Heights, filets, HMC, sectors | Good. Missing: carrières, inondation, protected trees |
| Risks | List **by commune**, clay at the point | Weak: a commune list says little about a parcel |
| Climate | One year of temperature and rain, ERA5 | Replace |
| Air | Index at this moment | Remove. One hour's air is not a design input |
| Transport | OSM stops within 500 m | Replace in Île-de-France. A failed request reads "Aucun arrêt", kept 7 days; métro stations can be labelled "Gare" (code read, not run) |

## 3. Climate and wind

| Data | Design question | Source, licence | Tested today | Traps | Verdict |
|---|---|---|---|---|---|
| **Station records, daily and hourly** | Real heat, rain, wind | Météo-France, official, Licence Ouverte | **[T]** Paris hourly 2020–24: 9 MB, 1.1 s, direct, no key. Updated today. Bayonne area: Biarritz station has wind | One file per département; Pyrénées-Atlantiques is 36 MB for the same years. Many stations have no wind | **Now** |
| **ERA5 via Open-Meteo** | Same, anywhere | Private service; data CC BY 4.0 | **[T]** 10 years hourly: 0.7 s, 0.4 MB, direct, no key | Model on a coarse grid. Terms, see below | **Replace** |
| **Future climate (TRACC)** | Hot days, heavy rain in 2050 | [Climadiag Commune, DRIAS](https://meteofrance.fr/sites/meteofrance.fr/files/files/editorial/brochure_climadiag_communes_web_4.pdf), Météo-France | Pages answer **[T]**; figures not read. I found no open API. TRACC: +2.7 °C in 2050, +4 °C in 2100 **[R]** | Copying figures by hand needs a date and a source | **Link** |
| **Heat island, CSTB** | Is this district hotter? | CSTB, Licence Ouverte | **[T]** 7 MB file, 1,955 districts. Test district: index 8.03 | One value for over 1 km. Useless to compare two sides of a block | Later |
| **Heat island, Institut Paris Region** | Heat by street block | Open licence stated | **Failed**: server unreachable. The most useful, if it returns | Exact vintage to check | Retest |

### Why the climate source must change

Ten-year averages, 2015–2024, both computed today **[T]**:

| Per year | Montsouris, measured | ERA5, used by Polis |
|---|---|---|
| Days reaching 30 °C | **19.7** | 12.4 |
| Nights staying above 20 °C | **9.1** | 3.6 |
| Rain | 681 mm | 795 mm |

For summer comfort, ERA5 gives a falsely reassuring answer. At Montsouris, 1961–1990 had 6.4 days at 30 °C. The change is worth one line in every notice.

**Open-Meteo's terms.** The free service "may only be used for non-commercial purposes". Its examples of commercial use include "commercial products" and "undisclosed research at commercial entities". An architect's paid studies are not named, but **I would treat them as not allowed**. Either stop using it, buy the paid plan (price not published on the page I read), or ask them in writing. Météo-France stations remove the question for most sites.

### What a wind rose can and cannot say

The rose describes wind **10 m above open ground**, not a street. Paris stations differ widely, 2020–2024 **[T]**:

| Station | Mean speed | Under 1.5 m/s |
|---|---|---|
| Tour Eiffel (330 m) | 7.2 m/s | 4 % |
| Montsouris | 3.1 m/s | 10 % |
| Longchamp | 2.5 m/s | 29 % |

- **Use it for:** prevailing directions by season, which sides take wind and driving rain, a first view on cross-ventilation, where not to put a terrace.
- **Never use it for:** speed in a street, courtyard or passage, comfort of a terrace, façade loads, natural ventilation rates. Streets channel wind, courtyards shelter or swirl, corners accelerate.
- **A real pedestrian comfort study needs** a wind tunnel or CFD model with the surrounding buildings, many directions, local wind statistics and a comfort scale. The [City of London guidelines](https://www.cityoflondon.gov.uk/assets/Services-Environment/wind-microclimate-guidelines.pdf) **[T]** ask for 36 directions and surroundings within 400 m. They require no study up to the average height of the neighbours unless the use or location is sensitive, and CFD **or** wind tunnel from there to twice that height. This is London practice, not a French rule, but a sensible trigger for calling a specialist.

## 4. Risks, ground, water

| Data | Design question | Source, licence | Tested today | Traps | Verdict |
|---|---|---|---|---|---|
| **Géorisques** (PPR, cavités, radon, clay, polluted ground) | Blockers for the site | State and BRGM, official | **Closed.** Nothing could be tested | Closes on holidays; error page looks like success | **Fix now**, retest after 4 January |
| **Paris: carrières, inondation** | Foundations, basements | Ville de Paris, ODbL | **[T]** 0.25 s, direct. None at the test point; a 14e point falls in a quarry sector | "Sans valeur réglementaire". Version voted in November 2024 | **Now** |
| **Paris: zonage pluvial** | How much rain to manage on site | Ville, ODbL, revised zoning in force 1 January 2026 | **[T]** Test point: "Gestion à la source de la pluie 10 mm" | Read the règlement for the exact obligation | **Now** |
| **Paris: caves, 1910-type flood** | Basements, technical rooms | Ville, ODbL | **[T]** None at the test point | Dates from 2017 | **Now** |
| **Clay map 2026** | Foundations | State copy of the official map, Licence Ouverte | **[T]** 0.2–0.8 s, direct. Bayonne "Moyen"; no zone at the Paris point | "No zone" is not "no risk" | **Now**, as backup for Géorisques |
| **BRGM cavities, polluted ground layers** | Same | BRGM | **[T]** Returned nothing for the 14e, where the City shows quarries | **False all-clear.** Do not use | No |
| **Boreholes (BSS)** | Is there a soil log nearby? | BRGM, licence unspecified on data.gouv | **[T]** 7 around the Paris point, 34 in Bayonne; 0.4 s, direct | Gives locations. The logs are on InfoTerre, closed today | **Later**: list plus link |
| **Groundwater levels (Hub'Eau)** | Basement and nappe | State, official; licence not checked | **[T]** 66 measured points within about 1 km, 0.2 s, direct | **No reading after 2024.** The nearest, 42 m away, has one reading, from **1872** | Later, always with the date |

None of this replaces a **G1/G2 geotechnical study**, or in Paris the Inspection générale des carrières (its page not found today; contact it directly).

## 5. Noise, air, solar

| Data | Design question | Source, licence | Tested today | Traps | Verdict |
|---|---|---|---|---|---|
| **Classement sonore, Paris** | Must façades have reinforced acoustic insulation? | DRIEAT, official, Licence Ouverte | **[T]** Road layer: test point inside; rail: outside. 0.3–1 s, 0.2 MB, direct | The surface layer is one merged shape: **no road category**. That sits in the line layer (not tested) | **Now** |
| **Cartes de bruit stratégiques, Paris** | Which side for bedrooms? | DRIEAT, official, Licence Ouverte, 2022 maps | **[T]** Bands from 55 and 60 dB Lden around the point; night 50 and 55 dB. 0.3 s, direct | Modelled, not measured; says nothing of courtyards or bars. Elsewhere, one file per département | **Now** |
| **Bruitparif** | Same, with combined sources | Open licence for some map data **[R]** | Site answers **[T]**; no data service found | Licence differs by layer | Link |
| **Airparif, annual NO₂** | Where to take in fresh air | Airparif, ODbL | **[T]** 22.4 at the point; 0.2 s, direct | Layer name unclear ("NO2_2025_30"): confirm year and unit first | Later |
| **Roof solar potential (IGN)** | Is PV worth drawing? | IGN's service; producer and licence not checked | **[T]** 8.65 MWh/year for an existing roof; 0.6 s, direct | Existing roofs only, not your project | Later |
| **PVGIS** | Yield of your own roof | European Commission | **Closed** until 3 or 4 January. No key **[R]**; browser access unknown | Ignores neighbours unless you supply a horizon | Retest, then later |

## 6. Trees, buildings, heritage

| Data | Design question | Source, licence | Tested today | Traps | Verdict |
|---|---|---|---|---|---|
| **LiDAR HD heights** (surface MNS, above-ground MNH) | Real roofs and crowns, including private courtyards | IGN, official, Licence Ouverte, 50 cm | **[T]** 200 × 200 m: 0.6–1 s, 0.6 MB, direct. Works in Paris and Bayonne | Buildings and trees are mixed: remove footprints. **Flown in winter** (3 March 2023, 3 February 2023), so bare trees read too thin | **Now** |
| **Trees of Paris** | Species, height, trunk size | Ville, ODbL, updated yesterday | **[T]** 240 trees within 200 m, all with a height; 0.25 s, direct | Public trees only: **no private courtyards**. Can lag | **Now** |
| **PLU protected trees** | Can I touch it? What radius? | Ville, ODbL | **[T]** 4 within 500 m, with radius | No regulatory value; check the plan | **Now** |
| **BDNB** | Age, wall material, height, DPE of neighbours | CSTB, Licence Ouverte, twice yearly | **[T]** 6 buildings: 0.4 s, direct, no key. E.g. 1880, "BOIS – PIERRE", 26 m, class G. Works in Bayonne | [10,000 requests a month](https://bdnb.io/services/services_api/) **[R]**. Partly estimated **[R]**. Contains names of owning companies: do not store | **Now** |
| **DPE (ADEME)** | Energy class | ADEME, official, Licence Ouverte, updated 23 December | **[T]** 375 within 100 m; 0.4 s, direct | One flat is not the building; address matching imperfect | Through BDNB |
| **Monuments historiques** | ABF involved? Which monument? | Ministry of Culture; perimeters through the GPU | **[T]** Perimeters already in Polis, with the monument's name. The Ministry's old address no longer serves data; Atlas des patrimoines is in maintenance | Covisibilité stays the ABF's judgement | **Have it**; show the names |

## 7. Networks, access, amenities, market

| Data | Design question | Source, licence | Tested today | Traps | Verdict |
|---|---|---|---|---|---|
| **Heat networks (France Chaleur Urbaine)** | Is connection available, or compulsory? | State service; licence not checked | **[T]** Paris: network at 35 m, inside the priority perimeter, 50.3 % renewable. Bayonne: 840 m, outside. 0.1–0.2 s, direct | Obligation has exceptions; confirm with the operator | **Now** |
| **Stops, Île-de-France Mobilités** | Access; parking rules near stations | IDFM; ODbL (stops), Licence Ouverte (stations) | **[T]** 9 station entries within 800 m, with line; 0.2 s, direct | Île-de-France only; OSM elsewhere | **Now** |
| **Water, gas, power, telecom pipes** | Connections, diversions | [Guichet unique / DT-DICT](https://www.reseaux-et-canalisations.ineris.fr) **[R]** | No open precise plans found | Formal declaration, not a map to load | Link |
| **Amenities (OSM)** | Schools, shops, parks | OpenStreetMap, ODbL | **[T]** 123 within 500 m, 0.3 s, direct | Uneven outside cities | Later |
| **Sales (DVF)** | Local prices | State, Licence Ouverte, published to June 2026 | **[T]** 249 simple flat sales within 300 m in 2025, median about 10,100 €/m². 1.2 MB a year, 1.1 s, **needs the proxy** | Not Alsace-Moselle or Mayotte. Never re-identify people **[R]** | Later, when capacity returns |

**RE2020 and embodied carbon.** No site dataset helps at this stage. The useful inputs are above: heat network, solar, age and materials of what stands there. INIES was not tested. Leave the calculation to the BET.

## 8. The plan

### Step 1. Tell the truth, then the risks (S to M)
**Feeds:** dossier.
- Three states everywhere: *found*, *nothing found (source, date)*, *not retrieved*. Never store a failure. Check that the answer is data, not a web page.
- Add for Paris: carrières, inondation, 1910 cellars, zonage pluvial, protected trees. Everywhere: clay 2026.
- Remove the instant air index. Name the monuments behind each AC1.
- **Accept when:** with Géorisques closed, Polis says "not retrieved" and succeeds on the next try after reopening; the 14e test point shows its quarry sector; the 11e point shows "nothing found" with source and date.

### Step 2. Measured climate (M)
**Feeds:** dossier; orientation reminder in the workshop.
- Nearest Météo-France station with enough data, with name, distance and altitude difference.
- Four figures: days at 30 °C, nights above 20 °C, yearly rain, heaviest day. Compare 1961–1990 with the last ten years.
- Extend the measured wind rose beyond Paris and remove Open-Meteo. Download each département once and keep only the totals. If no station is suitable, say so.
- **Accept when:** Montsouris gives 19.7 days, 9.1 nights and 681 mm for 2015–2024; Bayonne uses Biarritz; no request goes to Open-Meteo.

### Step 3. Trees in the volume workshop (L)
**Feeds:** 2D plan, 3D view, sun-hours map. **The most valuable step for design.**
- Crowns from LiDAR HD after removing buildings; species and height from the City where a tree matches.
- Trees shown in plan and 3D, individually removable, since some will be felled.
- Two sun maps: *without trees* and *with summer foliage*. State the assumed density; never one falsely exact figure.
- Protected trees with their radius in the plan.
- **Accept when:** on two sites you know, at least 9 in 10 large trees are in place within 2 m; the map changes when one is removed; without trees it matches today's result; editing stays smooth.

### Step 4. Noise, neighbours, energy, access (M)
**Feeds:** dossier; noise and building age as coloured layers in the 2D plan.
- Classement sonore (surface and line) and noise bands, Paris first.
- Age, material and energy class of buildings within 50 m, marked "estimated" where it is.
- Heat network distance and perimeter. IDFM stations at 500 and 800 m.
- **Accept when:** five Paris addresses match the official maps; each item shows source and year; no owner name is stored; outside Paris, missing noise reads "not covered", not "quiet".

**This must not delay PLU reading.** Do step 1 now. Take the others between milestones of `plan-pro.md`.

### Stays a link
Climadiag/DRIAS, Bruitparif, InfoTerre borehole logs, Atlas des patrimoines, network declarations, and the official risk report (ERRIAL/Géorisques).

## 9. What I advise against

- **Wind simulation, or speeds drawn in streets.** The picture would look like proof.
- **A single "site score".** It hides the one item that blocks the project.
- **Heat-island colours at parcel scale.** The tested data covers over 1 km per value.
- **Thinking an empty answer is good news,** especially quarries, polluted ground and groundwater.
- **Cerema's climate-zone file** (457 MB for Paris, size checked only) and the **APUR service** (useful content, but two requests took over 40 s today).
- **The Cerema DVF address I tested** (it works, but is labelled "preprod"), and Météo-France's keyed service: the open files suffice.
- **Mixing sources without saying so.** Paris and Bayonne will not have the same depth; show it.

## 10. Decisions for you

1. **Open-Meteo:** remove it (my recommendation), pay, or write to them? Until then, keep its figures out of client documents.
2. **Trees before noise?** I recommend yes, if the workshop is where you design. If most projects are on busy streets, swap steps 3 and 4.
3. **Outside Paris:** which two or three départements matter? Noise needs a separate check in each.
4. **Summer foliage density** in the sun map: a fixed assumption, or your choice per project? I recommend a visible setting.
5. **Existing site trees:** who confirms them? I recommend the géomètre's plan always overrides Polis.

## 11. Not verified

- All Géorisques content (PPR, cavités, radon, ex-BASOL), PVGIS and InfoTerre: closed today.
- The Institut Paris Region heat map: unreachable. TRACC figures by commune: not read.
- The road category in the classement sonore, the year and unit of the Airparif value, and noise data for Bayonne.
- Licences marked "not checked", and whether ODbL data (City, OSM, IDFM stops) creates duties if you distribute a derived database. A PDF with credits is a much smaller concern.
- Whether trees can be separated from buildings reliably enough. Step 3 must prove it on two sites before going further.
- Speeds are from one evening. Direct reading was checked from response headers, not inside Polis.
