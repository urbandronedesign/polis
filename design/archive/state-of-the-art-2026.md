# Site analysis: the state of the art, and where Polis stands

27 December 2026. Research only: no code was changed.

**Marks.** **[T]** I made a request today and read the answer. **[R]** I read the page. **[S]** I saw only a search extract: check before quoting. No mark: my own judgement.

## 1. Verdict

- **Polis is not behind on analyses.** Sun, sky view, radiation, outdoor comfort, quoted PLU rules and French open data already cover much of what the general tools offer.
- **It is behind on three things:** wind between buildings, comparing two states of a project, and checking a calculation against the real place.
- **The best evidence on teaching tables says: trust first.** COUP (Hamburg) is a table with projected wind, noise and pedestrian simulations. 58 master's students in 12 groups judged it. Real-time response was praised by 91.7 % of the groups; doubts about data accuracy came from 75 %, slowness from 66.7 %. Missing legends and scales were also reported. The authors ask for ranges instead of single values ([AGILE, 10 June 2026](https://agile-giss.copernicus.org/articles/7/5/2026/)) **[R]**.
- So the next step is not more layers. It is **predict, compare, measure**.

## 2. Urgent corrections for today's work

| Work | Is the choice right? | Mistake to avoid |
|---|---|---|
| **Wind particles** | Yes, for a field that has a source | Particles look like a measurement. Keep them out of places with no value, write "calcul approché" beside them, and offer a still picture. The number of particles must not suggest more wind |
| **Approximate wind field** | Yes as an experiment. The code (`src/analysis/windfield`) solves flow equations, which is more than the fast empirical models do | **No comfort class, no "safe" or "dangerous", until it is compared with a wind tunnel.** Use the open Japanese (AIJ) cases that [URock](https://gmd.copernicus.org/articles/16/5703/2023/) used (October 2023) **[R]**. Show ratios to the open wind, in 3 or 4 classes. Flat ground only, unless relief is solved too. Two documents still say "No" to street wind (`time-simulations.md`, `plan-next.md`): update them, or the app contradicts itself |
| **Views** | Yes | Trees are not walls, and LiDAR was flown in winter. Give leaf-on and leaf-off. The model stops at 200 m: say "vue libre jusqu'à la limite du modèle", never "vue dégagée". Never decide *covisibilité* |
| **Façade sun, effect on neighbours** | Yes, the strongest analysis Polis has | Hours of *possible* sun, not real sun. The French word "droit au soleil" must not appear: this is not a legal test |
| **Runoff** | Yes, as geometry | No volume, flow or depth: drains and kerbs are unknown. Filled hollows must stay visible, since they are where water may stay |
| **Soil** | Use **CoSIA** (IGN, 20 cm **[S]**) | **It shows what is seen from above.** A street tree is "feuillu" even over asphalt. On the Paris test site the tree rows of the boulevard hide the pavement **[T]**. Count "sous les arbres : sol inconnu" apart, never as permeable |
| **Block form, street profiles** | Yes | Give width, both heights and the ratio. State where the section is cut. Not a PLU measure |
| **15-minute access** | Yes, on real walking routes | **INSEE's "temps d'accès" file is by car**, not on foot **[T]** ([August 2026](https://www.data.gouv.fr/datasets/donnees-sur-la-localisation-et-lacces-de-la-population-aux-equipements)). Do not use it for walking. OSM alone gave lower scores than Google in 4 of 6 areas of Virginia ([2025](https://ideas.repec.org/a/eee/transa/v195y2025ics0965856425000576.html)) **[R]**. Compare OSM with INSEE's BPE |
| **Field survey** | Yes, and it is the most important | Add a *prediction before the visit*. Without it the survey only illustrates the maps |
| **Student synthesis** | Yes | Polis must not write the conclusion |
| **Future climate** | Yes, and it is now easy: section 4 | `site-data-plan.md` found no open source; **one appeared on 17 November 2026**. Do not subtract its 1976–2005 reference from Montsouris measurements: different period, different method. Always show the range |
| **Sale prices** | Yes, medians by section | **310 of 1,388 Paris sections and 50 of 227 in Nantes have under 11 flat sales [T]**: hatch them. The page's stated dates and its files disagree, so confirm the period first |
| **Heat zones** | Yes, as a description of form | A climate zone (LCZ) is **not a temperature**. One test point in central Nantes is class 8 ("bâtiments de grande emprise") although its height field reads 15 m **[T]**: this looks doubtful, so show the figures beside the class |
| **2021 population** | Yes | Imputed squares must be hatched: 79 % of squares, 20 % of people, nationally ([INSEE, 2026](https://www.insee.fr/fr/statistiques/fichier/8735106/documentation_donnees-carroyees_filosofi2021.pdf)) **[R]**. IGN's main layer gives no year with its squares **[T]**, and Polis's own code records it as 2015: do not label it 2021 |
| **Shared source database** | Yes | Store year, licence and date of reading with each answer. Never store a failure |

## 3. The tools

| Tool | What it analyses | Display, class or table use | Proof given |
|---|---|---|---|
| **Autodesk Forma** | Sun, daylight, wind, microclimate, carbon | Coloured surfaces. Used in studios in Texas and Monterrey **[S]** | Fast wind is an AI prediction, "more directional" than the detailed calculation ([Autodesk](https://www.autodesk.com/blogs/design-with-forma/formas-rapid-wind-analysis-offers-instant-insights-into-wind-conditions/), undated in the extract) **[S]**. No error figure found |
| **Infrared City** | Wind, comfort | Coloured maps; its wind model runs inside COUP | 0.31 m/s mean error against calculated flow, number of cases not given ([28 April 2026](https://website-48w.pages.dev/knowledge-base/wind-model-validation), on a test domain) **[R]** |
| **SimScale** | Full wind studies, comfort criteria | Animated flow | Vendor pages only ([undated](https://www.simscale.com/simulations/urban-microclimate/)) **[S]** |
| **Ladybug Tools** | Sun, sky, comfort, daylight | Inside Rhino 6–8 | Open code. Version 1.10, [March 2026](https://discourse.ladybug.tools/t/ladybug-tools-for-grasshopper-1-10-0-release/40026) **[S]** |
| **UMEP for QGIS** | Radiant heat, comfort, fast wind (URock) | Maps | **The best documented.** Version 4.6, [May 2026](https://plugins.qgis.org/plugins/UMEP/latest/) **[S]** |
| **Snaptrude** | Zoning, transit, sun and wind diagrams by an AI agent | Editable sheets | Each value marked high, medium or low confidence ([March 2026](https://www.snaptrude.com/blog/site-analysis-agent-six-cities)) **[R]** |
| **Aino** | Maps from a question | Maps for boards | No accuracy statement found. Third-party [review, 2026](https://flypix.ai/aino-tool-review/) **[S]** |
| **TestFit** | Feasibility, site limits | Plans | No sun or wind study, says a [third party](https://www.nomic.ai/compare/testfit-alternatives) (undated) **[S]** |
| **Giraffe** | Site figures | – | **Not verified**: only sales listings found |
| **ArcGIS Urban** | Sunlight added [July 2026](https://developers.arcgis.com/arcgis-urban-api/release-notes/2026-07-21/); scenario report | 3D web scenes | – **[S]** |
| **Rhino plugins** | Urbano (walking), Land Kit 2.2 (runoff, carbon; February 2026) | Inside Rhino | [Listing](https://www.food4rhino.com/en/app/urbano) **[S]**. Rhino.Inside itself is a bridge between programs, not an analysis |
| **MIT Madina** | Walking flows on a network | Python | [2025 paper](https://ideas.repec.org/a/eee/jotrge/v123y2025ics0966692325000213.html) **[S]**. It needs local counts to be credible. ETH tools: not verified |
| **UrbanSimul (Cerema)** | Land, sales, vacancy | Web maps | Reserved for public bodies ([training, 2026](https://urbansimul.cerema.fr/sites/urbansimul/files/fichiers/2026/07/Formation%20US%20Nov.%202026-1-1.pdf)) **[S]** |
| **Géoportail de l'urbanisme** | Official PLU files | Map and PDF | A structured format for rules is being written and **will not be compulsory** ([CNIG, June 2026](https://cnig.gouv.fr/IMG/pdf/260616_cr_gt_ddu_cnig_260611.pdf)) **[R]**. Reading the PDF stays necessary |

**Particles.** An open 2026 project draws GPU particles directly from its flow solver, and also offers slices and arrows ([AGILE, 2026](https://agile-giss.copernicus.org/articles/7/49/2026/agile-giss-7-49-2026.pdf)) **[R]**. Its proof is one isolated building, compared with other software. I found no study showing that particles help students understand wind better than arrows. Offer both.

## 4. The science: what runs in a browser

| Subject | Best practical method | In a browser? | Reliability |
|---|---|---|---|
| **Sun hours, sky view** | Rays on the real shapes | Yes, done | High; limited by the model of trees and roofs |
| **Daylight** | Sky component on the façade (VSC) | Yes, same rays | Good for comparing masses; one target does not ensure daylight indoors ([Lund, September 2024](https://lup.lub.lu.se/record/82efef7c-dbe6-4bfc-a272-dc29bb798791)) **[R]** |
| **Wind, empirical** | URock: zones around buildings, then mass balance | Yes in principle | In the real-city test, about 10 % of points were outliers for one wind direction and almost 20 % for another. Flat ground only; weak behind isolated trees ([2023](https://gmd.copernicus.org/articles/16/5703/2023/)) **[R]** |
| **Wind, AI** | Trained networks | Yes, if a free model existed | On unseen cities the highest speeds are still underestimated ([June 2026](https://arxiv.org/abs/2607.02560)) **[R]**. Those are the ones that matter for safety |
| **Comfort (UTCI)** | SOLWEIG and local wind | Yes, done by day | With 25 stations in Dortmund, error fell from 8.1 to 2.8 °C, **mostly by correcting wind**, not radiation ([August 2026](https://gmd.copernicus.org/articles/19/7389/2026/)) **[R]**. Polis is right to show two winds |
| **Noise** | CNOSSOS, in [NoiseModelling 5](https://noisemodelling.readthedocs.io/en/v5.0.0/index.html) (undated) | Not found | Needs traffic data. Use the official maps **[S]** |
| **Water** | Slopes and paths | Yes, being built | Good for direction, none for volume |
| **Walkability** | Routes on the network | Yes, through IGN | Depends on the list of places |
| **Green** | 3-30-300 | Yes | Window views, 1 m canopy maps and walking distance are the recommended methods; the "3" has the least evidence ([October 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC11090249)) **[R]** |
| **Biodiversity** | Surface coefficients (CBS) | Yes | Weights differ by town: a rule, so only from the PLU |
| **View quality** | Share of sky, green, buildings | Yes | Simulated and photographic views overlapped at only 0.53 on 40 windows ([July 2025](https://isprs-archives.copernicus.org/articles/XLVIII-G-2025/219/2025/)) **[R]**. Show the view, not a grade |
| **Carbon at massing** | Quantities × published ranges | Easy to calculate | I found no error figure for this stage. A single number would be false precision |

## 5. French open data

No key is needed for any row marked [T].

| Data | Date, detail, licence | Paris and Nantes | How to get it |
|---|---|---|---|
| **Future climate by commune** | [17 November 2026](https://www.data.gouv.fr/datasets/6afcb1e88283f213d6b965a6); 2030, 2050, 2100 with range; Licence Ouverte. Marked "**en cours de revue**" | **[T]** Nights over 20 °C, 1976–2005 → 2050: Paris 8 → 26 (20–31); Nantes 2 → 11 (7–15) | CSV, 6 MB per indicator |
| **Future hourly weather (ADEME)** | [+2, +2.7, +4 °C and heatwaves](https://www.data.gouv.fr/datasets/6881ddbfcb27381d10700f71), 2025 note; 8 stations; Licence Ouverte | **[T]** Trappes for Paris; for Nantes probably Tours (climate zone to confirm), far inland | CSV, 10 MB each |
| **CoSIA ground cover** | [November 2026](https://www.data.gouv.fr/datasets/6785ab6587a479263e133b6e); 15 classes, AI, not corrected; Licence Ouverte | **[T]** 3 dates: Paris 2018, 2021, 2024; Nantes 2020, 2022, 2025 | IGN map service, or file: Paris 29 MB, Loire-Atlantique 1 GB |
| **OCS GE land use** | [December 2026](https://www.data.gouv.fr/datasets/61489ec3e64c7f138f1b2e13), Licence Ouverte | **[T]** Paris 2018, 2021, 2024 (8 MB). Nantes 2020, 2022; newest not there yet | IGN download |
| **LiDAR HD** | [Service, September 2026](https://www.data.gouv.fr/datasets/mnh-lidar-hd), 50 cm, Licence Ouverte | **[T]** Tiles listed in Nantes; Paris tested earlier. National completion not confirmed | IGN service, no key |
| **INSEE squares 2021** | [Copy of March 2026](https://www.data.gouv.fr/datasets/66fd2924ca43b044d55a7b74), 200 m, Licence Ouverte. **Posted without an organisation's name**: compare with INSEE's own file first | National | **[T]** Parquet, 95 MB, readable in parts from a browser |
| **Census by IRIS 2023** | [October 2026](https://www.data.gouv.fr/datasets/6ad16a7506eea90157a47a35), Licence Ouverte | National | INSEE link; download not tested |
| **BPE 2025, amenities** | Places on 1 January 2025; [INSEE, 2026](https://www.insee.fr/fr/statistiques/8217525) **[R]**; about 130 MB. Contains names: do not keep them | National | **Refuses requests from a web page [T]**: use the local server |
| **BDNB buildings** | [Edition 2026-02-b](https://www.data.gouv.fr/datasets/61dc7157488f8cdb4283e3c3), Licence Ouverte | Already used | Service; national file 40 GB, no |
| **DVF sales** | [July 2021–June 2026](https://www.data.gouv.fr/datasets/5cc1b94a634f4165e96436c1), Licence Ouverte | **[T]** Medians: 31 MB file, open to browsers | [Statistics](https://www.data.gouv.fr/datasets/64998de5926530ebcecc7b15), October 2026 |
| **Climate zones (LCZ)** | [Cerema, 2022 images](https://www.data.gouv.fr/datasets/6641c562e5acdb35c0e6051d), Licence Ouverte | **[T]** Both cities: 457 and 220 MB | Query by point works, so no big file |
| **Air, Paris** | [Airparif](https://namek.airparif.fr/geoserver/Moyenne_annuelle/ows?service=WMS&version=1.3.0&request=GetCapabilities), NO₂ and PM2.5 for 2025; ODbL per the City **[S]** | **[T]** Separate 2030 layers exist: do not mix them up | Map service |
| **Air, Nantes** | [Air Pays de la Loire](https://data.airpl.org/) | **No open yearly NO₂ map found** | Say "non couvert" |
| **Noise** | [State maps, 2022 round](https://www.data.gouv.fr/datasets/67378549676cb14d38c40aa3) **[S]**; next round expected 2027 | Major roads and rail; no town-wide Nantes layer found | – |
| **Trees** | [Paris](https://opendata.paris.fr/explore/dataset/les-arbres/): 220,366, 25 December 2026, ODbL. [Nantes](https://data.nantesmetropole.fr/explore/dataset/244400404_patrimoine-arbore-nantes-metropole/): 124,583, February 2026, Licence Ouverte | **[T]** Public trees only | City services |
| **PCRS street plans** | [IGN](https://www.data.gouv.fr/datasets/61489dd66877c2679bc99d9c), December 2026, Licence Ouverte | Coverage of both cities **not verified** | IGN service |
| **People on foot** | – | **[T]** No pedestrian count found in either city's catalogue. [Bikes and vehicles in Paris](https://opendata.paris.fr/explore/dataset/comptage-multimodal-comptages/), today, ODbL | Students count |

Institut Paris Region's heat map by block: licence and service **not verified** today.

## 6. The next ten features

Ranked by teaching value against effort and trust. S: days. M: one to two weeks. These sizes are rough guesses for one developer.

| | Feature | Source and method | Limits to state | Accept when |
|---|---|---|---|---|
| **1** | **Prévoir, mesurer, comparer** (M). The student marks where it will be hot, windy, noisy; sees Polis's map; then measures on site | Field survey and existing maps. A reading has a time, a tool and a photo. Shown side by side | One reading is not a proof; phones measure noise badly | Two students make three predictions, visit, and print the three states without help |
| **2** | **Deux variantes, même échelle** (M) | Same views, hour, colours and figures | No score, no winner | The same volume twice gives zero difference everywhere |
| **3** | **"Et si l'hypothèse change ?"** (S). One switch on each calculated map: leaves, wind, roofs | Same engines, run with two assumptions; shows where the answer flips | Covers only the assumptions listed | On a test site, the zones that change match two separate runs |
| **4** | **Sol: avant, aujourd'hui, avec le projet** (M). Sealed, open, planted, unknown under trees | CoSIA at three dates, project's own surfaces | AI map; small changes may be errors. Not a PLU calculation | Areas add up to the parcel within 1 %; 20 points checked on the aerial photo |
| **5** | **Compter** (S). Ten-minute counts of walkers, uses, noise | Printed sheet, then points on the map | "10 minutes, mardi 14 h", never a daily total | A count can be entered at the table and never appears without its time |
| **6** | **Lumière du ciel en façade** (S), project and neighbours | Sky component by floor, with the façade rays | Compares masses; not indoor light; foreign targets are not French rules | Open wall and endless street match the exact formulas within 2 points |
| **7** | **Un jour d'été en 2050** (M). The same shade and comfort, on a future hot day | ADEME hourly files | A model for a climate zone, not the site; no city heat; by day only | Raw values match the file; the text says "modèle" and names the station |
| **8** | **Arbres vus, couvert, parc** (M). Three readings after 3-30-300 | Trees and LiDAR; canopy; walk to a park | Three facts, never one grade; private trees have no species | Canopy checked by hand on two blocks; walking distance matches IGN's route |
| **9** | **Le chemin à l'ombre** (M). Shade on the walk to the stop, by hour | IGN route, LiDAR surface, sun | Winter flight: bare trees read too thin | 10 points compared with photos taken at a known hour |
| **10** | **Garder ou démolir ?** (M). Sheet on what stands there: age, material, floors, volume | BDNB, BD TOPO, student's photos | Materials are declared, not checked. Quantities only, no carbon | Unknown fields stay "non renseigné"; volume recalculated by hand on two buildings |

**If only three:** 1, 2 and 3. They need no new data, answer the weakness found in Hamburg, and make every existing analysis worth more.

## 7. What not to build

| Not this | Why |
|---|---|
| Comfort or safety classes for wind (Lawson) | They need many wind directions, local statistics and a validated model |
| An AI wind model | Errors are largest at the peaks; no free, proven model found |
| Noise calculation, or noise by floor | No traffic data by street; official maps exist |
| Air quality particles | A yearly mean does not move. Motion would invent information |
| Flood depth or litres per second | Drains are unknown |
| Night heat or street temperature | The present model leaves out heat given back at night |
| Pedestrian flow simulation | No counts to check it in Paris or Nantes |
| One carbon figure at massing stage | No error range found |
| A site score, "15-minute" grade or view grade | Hides the reasoning that students must learn |
| AI-written synthesis | It does the exercise for the student |
| CBS or other coefficients outside the quoted PLU | They are rules: official source or nothing |

## 8. Not verified

- Two Autodesk pages, the IGN's CoSIA accuracy document and a 2026 paper on student site analysis refused access or had moved. Nothing above relies on their full text.
- No tool was opened or tested. Vendor accuracy figures are the vendors' own.
- Licences were read in catalogue entries, not in full legal texts.
- The code of today's analyses was read in part, while it was still being written.
