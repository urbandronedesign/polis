# Polis: open site analysis, after Aino

*27 December 2026. Compares Polis with [Aino](https://www.aino.world/) from its public pages only; its app was not opened.*
**[T]** = I made a real request today and read the answer. **[L]** = listed in the official catalogue, or tested in [`site-data-plan.md`](./site-data-plan.md).
Test place: 93 rue Sedaine, Paris 11e. No key was needed for any source below.

## 1. Verdict

**Go for the analysis, no-go for the platform.**

- Aino's core is: an address, many sourced layers, a question in plain language, a map ready to present, an export to CAD. Official French open data covers this well, often better than a worldwide tool can.
- Its accounts, live collaboration, permissions and audit logs need servers. Polis stays on the student's computer; the `.polis` file is how work is shared.
- Polis already goes further on two points: quoted PLU rules that a person confirms, and drawing volumes with live sun.

**First step, tried and dropped (27 December 2026): an open 3D city.** Open data has no façades, and at street level the result was not good enough to preview a project. Google's view, limited to the buildings near the parcel, is the preview; the workshop keeps plain blocks. IGN's measured roofs are used for the sun map only.

## 2. Aino's features, and what Polis does about each

| Aino | Polis today | Decision | Open source |
|---|---|---|---|
| Address to site analysis | Yes: parcel, PLU, risks, transport, climate | Extend | IGN, INSEE, State |
| 3D surroundings | Plain blocks to draw; Google near the parcel to preview | **Done** (open city dropped) | BD TOPO; Google through Cesium |
| Context maps: figure-ground, land use, density, streets | No | **Step 2** | BD TOPO: buildings with use, floors, date **[T]**; roads with width **[T]** |
| Map export: PDF, PNG, SVG | Text dossier only | **Step 2** | – |
| DXF and GeoJSON for CAD | No | **Step 3** | – |
| Walking and cycling areas | Walking times to transport, cycling network | **Done** for walking | IGN isochrones **[T]**, 0.2 s; cycling not checked |
| 15-minute city, amenities | Transport stops | **Step 4** | OpenStreetMap **[T]**; INSEE's official list to compare |
| Population, age, income, housing | Six maps, 2015 data | **Done**; 2021 to add | INSEE 200 m squares **[T]** |
| Noise, trees, flood, solar | Six environment and seven risk maps | **Done**, except solar | See `site-data-plan.md` **[L]** |
| Ask in plain language, get a map | Chat answers in text | **Step 6** | The school's Qwen server |
| Templates | No | **Step 6** | – |
| Your own files: GeoJSON, KML, CSV, DXF | No | **Step 7** | – |
| Compare several sites | No | **Step 7** | – |
| Use from Claude, QGIS… | Tools inside the app only | Later | – |
| Search all parcels of a city | No | Later, if a course needs it | Cadastre |
| Feasibility verdict | Hidden, at your request | Stays hidden | – |
| Accounts, live collaboration, permissions | `.polis` file | **No** | – |
| Google places, rents, HERE traffic, foot traffic | No | **No**: not open data | – |

## 3. Saving Cesium requests

**How it is counted.** One request is one opening of Google's city. It then lasts up to three hours, wherever you move. Reloading or reopening can cost another. The free plan has 1,000 a month, for "individual use only" ([Cesium FAQ](https://cesium.com/learn/google-photorealistic-3d-tiles-with-cesium-ion-faq/), [prices](https://cesium.com/platform/cesium-ion/pricing/)).

**What is not allowed.** Storing Google's tiles on disk to reuse them: Google forbids [pre-fetching, caching and offline use](https://developers.google.com/maps/documentation/tile/policies) beyond what each answer permits. Polis will not do it.

| Measure | Effect |
|---|---|
| **Plain blocks for daily work**, Google on its own button | Zero Cesium requests while drawing |
| Google only on a separate button that says it uses one request | No accidental opening |
| One opening kept while Polis runs | Already done: leaving and returning costs nothing |
| Monthly counter and a limit you choose | Shown on the button, and it stops at the limit. The app and each browser count apart; the true total is in the Cesium account |
| After three hours, ask before renewing | A forgotten window costs nothing |
| My automatic tests use a stand-in city | Google only for a final check |

For anything measured or printed, use the workshop's blocks, the context maps or the DXF: Google's view is for looking only.

## 4. The steps

Sizes: S, M, L. Each step is usable alone.

### Step 1. 3D surroundings (done differently)
- Dropped as a display: see section 1. Tested on 93 rue Sedaine and in Lyon.
- Kept: the sun map uses IGN's measured roofs (LiDAR HD), with trees as an option. Where there is no survey, flat-topped blocks, and Polis says so.
- Google's view shows the neighbours up to 50, 100 or 200 m, or the whole city. This makes it lighter; it does not change the number of openings counted.
- Openings are counted before each request, with a monthly limit set in the settings.

### Step 2. Context maps ready for boards (M): done, except green areas and PNG
- Figure-ground, building use, heights, age, density, streets by width, green areas.
- One graphic style, scale bar, north, legend, source and date on every map. A4 to A1, PDF, SVG and PNG at a true scale such as 1:1000.
- **Accept when:** a printed 1:1000 map measures correctly with a ruler; unknown use or age is a separate category, never a guess.

### Step 3. Export to CAD (M): DXF done
- DXF in metres, French Lambert-93 grid, one layer per theme: parcel, buildings with height, roads, contours, trees, and the student's volumes in 3D. GeoJSON for QGIS.
- **Accept when:** it opens in Rhino and AutoCAD at the right size and place. You will need to check this one: I cannot run them here.

### Step 4. People and daily life (M): transport, walking and population done; amenities not
- 5, 10 and 15 minutes on foot along real streets.
- What is inside: schools, shops, health, parks, stops, with what is missing. OpenStreetMap can be incomplete, so "none found" is not "none".
- Residents, ages, household size, housing age and income in INSEE squares, with their year. INSEE marks some squares as estimated; Polis will show that.
- **Accept when:** totals can be recomputed by hand for one site.

### Step 5. Environment (M): noise, trees, green spaces, NO₂, floods and ground risks done
- Noise bands, individual trees, quarries and floods, measured climate: steps 1 to 4 of `site-data-plan.md`, drawn as map layers.

### Step 6. Ask for a map, and templates (M)
- "Montre les bâtiments d'avant 1900 à moins de 300 m": Qwen chooses among fixed, tested tools. Polis computes the figures and draws the map; the model never invents a number or a layer.
- Four templates: urban context, 15-minute city, climate and comfort, housing. Each gives maps, key figures, sources and what was not found.
- Works without Qwen too: templates are buttons.
- **Accept when:** 20 prepared questions give the right map, and impossible ones get a clear "no data".

### Step 7. Own files and several sites (M)
- Drop a GeoJSON, KML, CSV or DXF on the map. Compare up to five sites side by side with the same method.

## 5. Decisions for you

1. **Google's view:** decided, it stays as the preview, near the parcel only.
2. **Order:** I put maps for boards before population data. Swap steps 2 and 4 if the course starts with social analysis.
