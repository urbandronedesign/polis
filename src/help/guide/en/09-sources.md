# Data sources

## How to read this chapter {#sources-read}

Each source is described by its producer, what Polis takes from it, its date, its licence and the credit to give, its precision and its limits. "To be checked" marks a point Polis does not establish itself: read the producer’s page before quoting it.

- **Cite**: on every document, name the producer, the dataset, the licence and the date you consulted it.
- **Licence Ouverte 2.0** (Etalab): free reuse if you give the source and its date. [Text](https://github.com/etalab/licence-ouverte/blob/master/LO.md)
- **ODbL**: give the source; a copy of the data itself (DXF, GeoJSON) stays under ODbL. [Text](https://opendatacommons.org/licenses/odbl/)
- **CC BY 4.0**: credit the author. [Text](https://creativecommons.org/licenses/by/4.0/)

> A source that does not answer gives « non récupéré » (not retrieved). It never means that there is nothing.

## Base maps and historical maps {#sources-maps}

| Source | Producer | What Polis takes | Licence and credit | Limits | Link |
|---|---|---|---|---|---|
| IGN plan and aerial photos | IGN, Géoplateforme | Background images | Licence Ouverte 2.0, "IGN" | Date of the photo to be checked | [cartes.gouv.fr](https://cartes.gouv.fr/cgu/) |
| OpenStreetMap base map | OpenStreetMap | Background images | "© OpenStreetMap contributors", ODbL | Made by volunteers | [Credit](https://www.openstreetmap.org/copyright), [tile policy](https://operations.osmfoundation.org/policies/tiles/) |
| Old maps and photos | IGN (Cassini: BnF and IGN) | Cassini, état-major, 1950, photos 1949 to 2010 | Photos from 1950 to 1995: Licence Ouverte 2.0. Other layers: licence to be checked | Old maps are only roughly aligned: do not measure the parcel. Photos assembled over several years | [Remonter le temps](https://remonterletemps.ign.fr) |

## Parcel, zoning and règlement {#sources-rules}

### Cadastre {#sources-cadastre}

- Producer: DGFiP, distributed by IGN (API Carto and parcellaire express).
- Polis takes the outline, reference and area of parcels, and the cadastre’s buildings.
- Licence Ouverte 2.0. Outlines precise to about 1 to 3 m: this is not a surveyor’s boundary.
- Link: [API Carto](https://apicarto.ign.fr/api/doc/), [cadastre.data.gouv.fr](https://cadastre.data.gouv.fr)

### Géoportail de l’urbanisme {#sources-gpu}

- Producer: the municipalities and intercommunal bodies, on the national planning portal (IGN API Carto).
- Polis takes the document in force, the zone, the prescriptions, the servitudes and the règlement file.
- Licence Ouverte, according to the site’s terms of use. [Terms](https://www.geoportail-urbanisme.gouv.fr/cgu/)
- Limits: publication is not complete everywhere. A missing servitude must be checked at the town hall.
- Link: [Géoportail de l’urbanisme](https://www.geoportail-urbanisme.gouv.fr)

### Paris and Nantes Métropole {#sources-local-plans}

- City of Paris: heights, lines, sectors and other markings of the PLU plans. ODbL. The City publishes them "without regulatory value": check them on the plan. [opendata.paris.fr](https://opendata.paris.fr/pages/home/)
- Nantes Métropole: what the PLUm leaves to its graphic documents. Licence Ouverte. [data.nantesmetropole.fr](https://data.nantesmetropole.fr)

> Polis never states a rule without its official text. See the chapter on rules (PLU).

## Buildings, ground and heights {#sources-ground}

| Source | What Polis takes | Precision and limits | Link |
|---|---|---|---|
| IGN, BD TOPO | Buildings, heights, streets, water | Outlines 1 to 3 m; height sometimes missing | [BD TOPO](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-TOPO) |
| IGN, LiDAR HD | Ground levels, roofs, vegetation | Ground: about 10 cm (stated by IGN). Flight date varies | [LiDAR HD](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_NUAGES-DE-POINTS-LIDAR-HD) |
| IGN, RGE ALTI | Ground levels where LiDAR HD is missing | Polis assumes 20 cm of error | [RGE ALTI](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_RGE-ALTI) |
| IGN, CoSIA | Land cover read by a program from summer photographs | The ground under trees is not known | [CoSIA](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_COSIA) |
| CSTB, BDNB (with ADEME energy diagnostics) | Year, materials, storeys, dwellings, energy class of the buildings on the parcel | Declared or estimated values; the service gives no edition date | [BDNB](https://bdnb.io) |
| BRGM, borehole bank and lithology map | Boreholes within 300 m, broad rock family | Map at 1:1,000,000; licence not stated by the service | [InfoTerre](https://infoterre.brgm.fr/) |

Licence Ouverte 2.0 for IGN and BDNB. Polis asks the BDNB nothing about owners.

## Addresses, territory and transport {#sources-transport}

| Source | What Polis takes | Licence and credit | Limits | Link |
|---|---|---|---|---|
| Base Adresse Nationale (IGN geocoder) | Address search, street numbers | Licence Ouverte 2.0 | Only a house number is a precise place | [BAN](https://adresse.data.gouv.fr) |
| geo.api.gouv.fr | Municipalities and outlines | Licence Ouverte 2.0 | | [API](https://geo.api.gouv.fr) |
| Île-de-France Mobilités | Stops, lines, routes, weekly service outside holidays | Licence Ouverte 2.0 or ODbL depending on the dataset | Île-de-France only; may not be up to date | [Portal](https://data.iledefrance-mobilites.fr) |
| OpenStreetMap (Overpass) | Stops outside Île-de-France, cycle ways, green spaces, trees | "© OpenStreetMap contributors", ODbL | Volunteers: objects may be missing | [Overpass](https://overpass-api.de) |
| IGN, walking times | Areas within 5, 10 and 15 minutes | Licence Ouverte 2.0 | Fixed pace of 4 km/h | [Routing](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/calcul-itineraire/) |
| City of Paris, traffic counts | Vehicles by street and hour | ODbL | Data not shipped with this version: Polis says so and moves no vehicle | [Counts](https://opendata.paris.fr/explore/dataset/comptages-routiers-permanents/) |

## People, daily life and prices {#sources-people}

### Population {#sources-population}

- INSEE, Filosofi, 200 m squares: 2021 in Paris and Nantes Métropole (published 12/02/2026), 2015 elsewhere.
- Licence Ouverte 2.0. Squares mostly with fewer than 11 households are estimated by INSEE.
- Link: [INSEE](https://www.insee.fr/fr/statistiques/8735162)

### Facilities {#sources-facilities}

- INSEE, Base permanente des équipements, prepared for Paris and Nantes Métropole. Year and publication date are shown on screen.
- Parks and stops: OpenStreetMap, with the date of the extract.
- Licence Ouverte 2.0 (INSEE), ODbL (OpenStreetMap). Link: [BPE](https://www.insee.fr/fr/statistiques/8217525)

### Flat prices {#sources-prices}

- DGFiP, geolocated property sales (October 2026 delivery, sales 2023 to 2025); Etalab cadastre sections of September 2026.
- Median by section, for Paris and Nantes Métropole. Under 11 sales, no price.
- Licence Ouverte 2.0. Using it to identify people is forbidden.
- Link: [DVF](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees)

## Environment {#sources-environment}

| Source | What Polis takes | Date | Licence | Precision and limits | Link |
|---|---|---|---|---|---|
| Airparif | Nitrogen dioxide, annual mean | Year shown | ODbL | Modelled on 12.5 m squares, Île-de-France | [Airparif](https://data-airparif-asso.opendata.arcgis.com) |
| Open-Meteo (CAMS model) | Today’s air quality index and particles | Today | CC BY 4.0 | Cells several kilometres wide | [Air](https://open-meteo.com/en/docs/air-quality-api) |
| DRIEAT Île-de-France | Road noise, Greater Paris | 2022 | Licence Ouverte 2.0 | Calculated noise | [DRIEAT](https://www.drieat.ile-de-france.developpement-durable.gouv.fr) |
| Cerema | Road noise elsewhere; local climate zones | 2022; version of 10/12/2024 | Licence Ouverte 2.0 | National noise map precise to about 7 m | [CartaGene](https://cartagene.cerema.fr/portal/home/) |

For trees, Polis reads the city’s register where it knows one, then OpenStreetMap.

| City | Licence | Link |
|---|---|---|
| Paris | ODbL | [Trees](https://opendata.paris.fr/explore/dataset/les-arbres/) |
| Lyon | Licence Ouverte 2.0 | [Street trees](https://data.grandlyon.com/portail/fr/jeux-de-donnees/arbres-alignement-metropole-lyon/) |
| Bordeaux | Licence Ouverte | [Tree heritage](https://opendata.bordeaux-metropole.fr/explore/dataset/ec_arbre_p/) |
| Nantes | Licence Ouverte | [Tree heritage](https://data.nantesmetropole.fr/explore/dataset/244400404_patrimoine-arbore-nantes-metropole/) |
| Toulouse | Licence Ouverte 2.0 | [Urban trees](https://data.toulouse-metropole.fr/explore/dataset/arbres-urbains/) |
| Strasbourg | Licence Ouverte 2.0 | [Tree heritage](https://data.strasbourg.eu/explore/dataset/patrimoine_arbore/) |
| Rennes | ODbL | [Trees](https://data.rennesmetropole.fr/explore/dataset/arbre/) |

Private trees are often missing.

## Risks {#sources-risks}

- **Géorisques** (State, BRGM): risks listed for the municipality, clay, prevention plans, groundwater, cavities. Licence Ouverte 2.0.
- Flood studies, polluted soils, former sites, classified installations: the general terms of Géorisques announce Licence Ouverte 2.0, except for data marked as belonging to a third party. Polis has not read the licence of each set and writes « licence à confirmer » (licence to be confirmed). [Terms](https://www.georisques.gouv.fr/cgu)
- **City of Paris**: zones of the 2024 PLU and cellars flooded in 1910. ODbL.
- Clay: map at 1:50,000, not precise to the parcel. The cavity database is very incomplete.
- Every risk map is indicative: check the official document.
- Link: [Géorisques](https://www.georisques.gouv.fr)

## Weather and climate {#sources-weather}

### Météo-France stations {#sources-meteofrance}

- Hourly and monthly files by département, and sheets of the 1991-2020 normals.
- Licence Ouverte. A station is not the site: beyond 60 km Polis does not use it.
- Link: [hourly](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires), [monthly](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-mensuelles)

### ERA5 model {#sources-era5}

- ERA5 reanalysis (Copernicus) served by Open-Meteo: a model, not a measurement, on a grid of about 25 km.
- CC BY 4.0. The free service is for non-commercial use only.
- Link: [documentation](https://open-meteo.com/en/docs/historical-weather-api), [terms](https://open-meteo.com/en/terms)

### Future climate {#sources-future}

- « Le climat demain » (tomorrow’s climate): Météo-France, Climadiag Commune (TRACC trajectory), published on data.gouv.fr, Licence Ouverte. Indicators marked "under review"; one value per municipality, 8 km cells. [Method](https://drias-climat.fr/document/Rapport-TRACC-Partie1-V8-web-72DPI.pdf)
- « Un jour d’été en 2050 » (a summer day in 2050): prospective data from ADEME and Météo-France, Licence Ouverte 2.0, planned for Paris and Loire-Atlantique. They must be prepared by hand and are not shipped with this version: Polis says so and shows no value. [Dataset](https://www.data.gouv.fr/datasets/donnees-climatiques-prospectives-france-2-7degc)

## Data prepared inside Polis {#sources-prepared}

Some data are cut out in advance and shipped with the application: prices, 2021 population, local climate zones, limits of Paris and Nantes Métropole, facilities, parks and stops. They carry the date of their preparation, not today’s. Outside Paris and Nantes Métropole they do not exist; for population, Polis then shows the 2015 squares.

## Google’s realistic view {#sources-google}

- Google Photorealistic 3D Tiles, received through Cesium ion with **your** key. The credit is shown on screen; the date of the images is not given.
- **For looking only.** Do not measure, do not trace, do not copy the buildings, do not copy the picture into a printed or digital document, do not show it beside another map.
- Your volumes are placed on IGN ground levels; no calculation uses Google’s images.
- Terms: [Google](https://developers.google.com/maps/documentation/tile/policies), [Cesium](https://cesium.com/legal/terms-of-service/). Prices and quotas: see the chapter on connectors.

## Your own data {#sources-own}

Photos, sketches, counts, interviews, routes and attached files are observations made by people, at a moment. They are neither a producer’s measurements nor rules. You remain responsible for them, in particular for people who can be seen or are quoted.

## How Polis saves calls {#sources-saving}

- Answers from public services are kept on the computer that runs Polis and used again: one day for zoning and servitudes, a week to a month for most, a year for terrain. The least used answers are deleted when the store is full.
- Questions are asked for a square of ground: neighbouring parcels share the answer.
- If a service is down, Polis shows its previous answer with its date.
- An answer carrying a key is never kept; base maps, Google and the assistant do not go through this store.
- In « Site », « Appels aux services » (calls to services) counts calls made and avoided; « Redemander aux services » (ask again) forgets and reads again.
- In the installed application, « Fichier » (File) then « Mes données… » (My data) shows the folder of your data and the project library.

## What goes out to the internet {#sources-outbound}

| When | What leaves | To |
|---|---|---|
| You search for an address | The text typed | IGN |
| You choose a parcel | Its position, outline or municipality | The public services above |
| You look at a map | The area shown | IGN or OpenStreetMap |
| Future climate | The municipality number | data.gouv.fr |
| Base map of a connector | The area shown and your key | The chosen service |
| Realistic view | The area looked at and your key | Cesium and Google |
| Local assistant | Nothing, except an address the assistant looks up | IGN, for that address |
| Internet assistant | The question and what the assistant reads of the project, after your consent | The chosen provider |
| Installed application | A check for a new version at launch | GitHub |

Your field notes and synthesis go to a remote assistant only after a separate consent. Some requests (weather, ground levels, surroundings) carry the precise position of the parcel: treat a project’s address as information given to these services.
