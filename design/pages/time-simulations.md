# Simulations over time: what Polis can honestly calculate

Module `src/simulation/**`, styles `src/styles/simulation.css`. Written 27 December 2026, corrected the same day after a building-physics review. For the workshop (Projet, Volume).
Three words, never mixed on screen: **mesuré** (an instrument), **modélisé** (a weather model), **calculé** (this module).

## 1. Assessment

| Phenomenon | Go? | Method | Checked against | Must not claim |
|---|---|---|---|---|
| Sun position, day and year, legal time | **Yes** | NOAA equations already in `sunpos.ts`; Paris clock with DST | JPL Horizons, NREL SPA sample | — |
| Shadows at an hour | **Yes, exists** | The 3D view's own shadows; the time bar drives them | — | Shade of what is not loaded (beyond 200 m) |
| Hours of direct sun: ground, roofs, façades, project and neighbours | **Yes** | Rays every 10 min (day) or 30 min on the 15th of each month (season), sun over 5° | Long wall solved by hand; north and south façades | A regulatory sunlight study. Real hours: the sky is taken as clear |
| Sky view | **Yes** | 256 equal parts of the sky, cosine-weighted | Exact formulas: open field, façade, endless street, square courtyard | Daylight inside a room |
| Solar radiation, kWh/m² | **Yes, with reserves** | Hourly total → Erbs 1982 → Hay & Davies 1980; ESRA for a clear sky | pvlib on SARAH-3 satellite data, Paris and Lyon | PV yield. Reflected light is NOT counted |
| Trees, leaves on or off | **Yes, as an assumption** | Published light transmission: 3 % in leaf, 50 % bare; evergreen when the record says so | Half and full shade under one crown | The leafing date of a given tree |
| Temperature, humidity, wind, sun, rain by hour | **Yes** | A real recorded day. No average day is made up | Completeness counted; nothing filled in | The site's own microclimate: it is the station's or the model's |
| Outdoor comfort (UTCI), sun against shade, by day | **Yes, to compare two places at one hour** | SOLWEIG 1D equations for radiant temperature, official UTCI polynomial, two winds | SOLWEIG's code (agreement, not exactness), UTCI authors' test set | The temperature it will be; the effect of wind between buildings; cooling by trees or water |
| Comfort after sunset | **No** | Heat given back by ground and walls is the main effect at night, and this model has none of it | | |
| Wind by season and part of the day | **Rose only** | Counts of recorded hours | Same counting as `data/wind.ts` | Anything about a street or a courtyard |
| Wind through the streets | **Trial, to compare large zones and see where a project makes it windier** | Steady flow equations, 4 m cells, ratio to open ground in 4 classes | AIJ wind-tunnel cases A, C, E: within one class 97 %, exact class 52 % (a constant answer gives 54 %) | The wind at a point; shelter; comfort or safety; the effect of trees, slope or gusts |
| Rain and runoff over time | **No** | Slope and flow direction do not change with the hour, and nothing open gives the drains or how the soil drinks. The hour's rain is in the weather chart; the slope belongs to the relief layer | | |
| Noise by hour | **No** | Only Lden and Ln (night) maps are published: two pictures, not a clock. They stay in the noise theme | | |
| Air (NO₂) by hour | **No** | A yearly mean: one picture | | |
| Transport by hour | **Not here** | `volume/transit.ts` has the real timetable and its own hour | | |
| Heat island, wall temperature, snow, fog | **No** | No open measure at this scale | | |

## 2. How it is calculated

- Every obstacle is a triangle (`shapes.ts`): flat blocks, measured roofs (`lod2.ts`) and imported models go down the same path.
  Trees are ellipsoids. The terrain is IGN's (2.5 m), then a horizon up to 8 km.
- For each cell and direction the engine notes what is in the way; all maps are weightings of these notes. The surroundings are noted once.
  When the project moves, only the project is traced again. That is why the map follows a drag.
- Read surfaces: ground within 20 m of the parcel, buildings within 20 m, the project. About 17 000 cells, 0.7 to 1.5 m.
- Work is done in a worker. A coarse map comes first (cells three times larger), then the fine one.
  A newer request stops the older one. While dragging, only coarse maps are made.
- **Three states.** "Avec le projet"; "État actuel" = the parcel's buildings, and those taken away, standing, no project; "Parcelle vide" = none of them.
  Each has the parcel's trees, except those under the drawn building. Changes are shown against either. Without buildings on the parcel the last two are one, and one is offered.
  If the removed buildings are shown again, "Avec le projet" counts them too. A mean is taken over the ground left unbuilt in its own state.

### Weather
- Paris: Météo-France hourly file (Montsouris, 9 MB), read at once. Elsewhere ERA5 at once, and a button for the measured file, with its size.
- A date inside the five years: that day as recorded. Any other date: the real day closest to the month's average, and it is named.
- Kept on the computer (Cache API, `polis-meteo`) for the year. A failure is never kept.
- When the clocks changed between the date and the real day that stands in, both are matched by UTC: the sun and the weather stay together.
- An hour of the file is the one that ends at the chosen minute or after it, for the map, the weather chart and the point's reading.
- Coordinates sent to Open-Meteo are rounded to 0.1°.

### Comfort: assumptions that weigh
- Ground and wall temperatures are estimated from the sun's height, not measured: UMEP's formula as corrected in 2021, `(slope × noon + start) × sin`, times the clearness of the hour's total.
- **Wind is the largest unknown.** Each value is given for two winds, the station's and 30 % of it (0.5 m/s at least), in whole degrees. A stress class is named only when both agree. Colours use the station's.
- **No map when wind weighs as much as sun and shade**: the range alone is written. At Montsouris, 2020–2024, sun over 5°: the map is given for 57 % of the hours from May to September, 12 % in December.
  Mean range from wind alone, in the shade: 3 °C in summer, 7 °C in December. Mean gap between sun and shade: 4 °C and 2 °C.
- Sun over 5° only, no evening, no night.
- Reflected short waves: one bounce on the ground and walls (albedo 0.16 to 0.20).

## 3. Validation

| Check | Result |
|---|---|
| Sun height, 96 hours, Paris and Lyon, against JPL Horizons | RMSE 0.004°, max 0.009° |
| Sun azimuth, same | RMSE 0.005°, max 0.011° |
| NREL SPA sample | azimuth 194.3400 for 194.3402; zenith 50.1275 for 50.1280 |
| UTCI against the authors' polynomial, 921 cases | RMSE 0.03 °C, max 0.05 °C |
| UTCI against the full Fiala model, all 921 cases | bias −0.1, RMSE 1.2, max 3.7 °C (the polynomial's own error) |
| The same over −15 °C, 696 cases | bias 0.1, RMSE 1.0, max 3.4 °C |
| Radiant temperature against SOLWEIG 1D's code, corrected, 360 cases | RMSE 1.1 K, max 2.4 K: **agreement with the code, not exactness** (see below) |
| Sky view: street, courtyard | within 2 points of the exact value |
| Sun hours behind a long wall | within 0.34 h |

Yearly radiation, kWh/m², satellite data 2020–2024 (SARAH-3), no reflection. "Same split": pvlib given the same Erbs estimate, so only our geometry and time steps are judged.

| | Paris, ours | pvlib Hay-Davies | same split | pvlib Perez | Lyon, ours | pvlib Hay-Davies | same split | pvlib Perez |
|---|---|---|---|---|---|---|---|---|
| Level | 1247 | −0.4 % | −0.4 % | −0.3 % | 1431 | −0.2 % | −0.2 % | −0.1 % |
| 35° south | 1415 | −0.9 % | 0.0 % | −3.3 % | 1633 | −0.4 % | +0.1 % | −2.7 % |
| South wall | 864 | −1.9 % | +0.7 % | −6.8 % | 968 | −1.2 % | +0.5 % | −6.3 % |
| East wall | 660 | −0.5 % | +1.7 % | −4.7 % | 702 | +0.2 % | +2.3 % | −5.5 % |
| West wall | 609 | −4.6 % | +0.8 % | −9.1 % | 689 | −3.5 % | +0.6 % | −8.7 % |
| North wall | 259 | +0.1 % | +0.8 % | −3.2 % | 237 | −0.8 % | +0.3 % | −10.4 % |

- **PVGIS could not be used**: on 27 December 2026 its service answered with a notice of temporary unavailability. SARAH-3 is the satellite family it relies on.
- Perez is generally held to be the better sky model for walls: expect our walls to be 3 to 10 % low, before reflections.
- Reflections: an open wall over ground of albedo 0.2 would gain about 0.1 × the level total, 125 kWh/m² a year in Paris: +14 % on a south wall, +48 % on a north one. This is the largest known gap, and it is said on the legend and on exported pictures.
- Station against satellite, level ground: Montsouris 1206 for 1252 (−4 %), Bron 1335 for 1434 (−7 %). The input is no surer than that.
- ESRA against Ineichen, same turbidity (3.5): beam 1 to 7 % higher, diffuse 7 to 27 % higher (the most with a low sun).

### Radiant temperature: which code, and what it proves
The reference is UMEP's `Solweig1D_2019a_calc.py` with **two** changes. A first version of this page named only one.
1. `Kup`: diffuse and wall light are multiplied by the ground's albedo; the published 1D code reflects them whole.
2. `Lup`: `Ta + Tg × shadow` in place of `gvf + Ta + Tg`; the published 1D code warms the ground in the shade as in the sun, and adds a 0 to 1 view factor to a temperature.

Both follow the 2D version. RMSE over 5 days × 3 hours × 3 skies × 4 sky views × sun or shade (K):

| Reference | Our first formula | Our formula now (surfaces of 2021) |
|---|---|---|
| As published | 7.9 | 7.4 |
| Change 1 only | 3.1 | 3.2 |
| Change 2 only | 5.8 | 5.2 |
| Both | 1.0 | 1.6 |
| Both, and UMEP's surface formula of 2021 | 1.5 | **1.1** (sun 1.0, shade 1.1, max 2.4) |

SOLWEIG itself was 4.8 K (RMSE) from measurements over 7 days at two places in Göteborg (Lindberg, Holmer and Thorsson 2008, doi 10.1007/s00484-008-0162-7; figure read in the abstract).
That, not 1.1 K, is the order of error to expect, before the wind.

## 4. On screen
- One date and hour for all views: the bar under the plan and the 3D. Slider = legal time; the light band is the day; sunrise, highest sun and sunset are written.
- Player: a day, or the year at a fixed hour. With `prefers-reduced-motion` it moves by whole hours or months, and only once asked to.
- Colours lie on the ground, walls and roofs, unlit, so they match the legend. Same ground colours on the plan.
- Class limits never move for a given period. 0 h of sun is a class of its own; the others go on to 12 h, or every roof of June would be one colour. Winter radiation has its own limits (0, 20, 40, 60, 90, 120).
- UTCI keeps the official limits, some cut in two. The legend gives degrees; the words come with a value, when both winds agree.
- Changes: orange for a gain, grey "sans changement", violet for a loss. The words follow the sign: a tree taken away gives sun back.
- Legend strip: "Simulation", what, when, with or without the project, "aperçu" while coarse. Missing inputs are named; no map is drawn without its weather.
- The exported 3D picture has its colour key, title, date, period and weather day under it (`withKey`).

## 5. Limits
- Buildings beyond 200 m do not cast shade; the relief does. The low sun is therefore overestimated on an open site, and a tower at 300 m is missed.
- Leaves from 1 April to 14 November: an assumption, the same as the workshop's drawing. An hour under a bare tree counts as half an hour.
- Every crown has the same shape and lets the same light through. Columnar trees are drawn lower to the ground than they are counted.
- An overhang is counted; a window recess, balcony or parapet that is not modelled is not.
- Imported models count as prisms, as in the workshop's shadows.
- The wind rose keeps its own outer ring for each part of the day; its circles are labelled.
