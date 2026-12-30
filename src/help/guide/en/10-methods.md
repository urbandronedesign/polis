# Calculation methods

## Before reading a result {#methods-read}

A Polis result is calculated, not measured, unless it carries the name of a producer’s measurement. It describes what is loaded: buildings, terrain and trees around the parcel. No calculation is a regulatory, geotechnical, acoustic, thermal or wind study. « Non calculé » (not calculated), « non récupéré » (not retrieved) and « non déterminé » (not determined) do not mean zero.

## Sun position and sun hours {#methods-sun}

- **Question**: where does the sun reach, and for how long?
- **Input**: latitude, date, legal time, BD TOPO buildings, LiDAR roofs, terrain, trees, the drawn volume.
- **Method**: sun position (NOAA and Meeus), one ray towards the sun every 10 minutes, noting what blocks it. For a season or the year, the 15th of each month stands for the whole month, every 30 minutes.
- **Assumptions**: cloudless sky ("possible sun"); sun ignored below 5° of height; no building counted beyond the loaded area (about 200 m on each side of the parcel), so a low sun may be overestimated; distant relief counted up to 8 km in the simulations only; leaves from 1 April to 14 November; a crown passes 3 % of the sun in leaf, 50 % bare (Konarska et al., 2014).
- **Error**: height of the sun compared with the JPL (NASA) ephemerides: typical difference of 0.004°. Shadow error comes mostly from heights and missing objects.
- **Not to be used as**: proof of a right to sunlight or of compliance.

The yearly summary of the « Site » step (noon height, day length) uses a coarser formula, accurate to about 1°.

## Sky light and energy received {#methods-light}

- **Question**: how much of the sky does a surface see, and how much energy does it receive?
- **Method**: 256 directions spread over the sky; energy from measured radiation (Erbs et al., 1982; Hay and Davies, 1980) or an ESRA clear sky with a Linke turbidity of 3.5 (assumption).
- **Not counted**: light reflected by the ground and façades. The true value is higher, above all on north walls.
- **Not to be used as**: a daylight factor of a room, or a photovoltaic yield.

## Felt temperature {#methods-comfort}

- **Question**: what does a person feel outdoors, in sun and in shade?
- **Method**: mean radiant temperature, which sums up the sun and heat received from all sides (SOLWEIG 1D equations), then the UTCI index, which adds air, humidity and wind, for a person walking slowly. Daytime only.
- **Assumptions**: ground and wall temperature estimated from the height of the sun; two winds, the station’s and 30 % of it (at least 0.5 m/s); no evaporation from trees or water.
- **Error**: the UTCI formula differs from its full model by about 1.2 °C. For the radiant temperature, not the felt one, SOLWEIG differed from measurements by about 4.8 °C (Göteborg, 2008 article). The real wind between buildings is the largest unknown. Compare sun and shade; do not quote a value alone.
- **Not to be used as**: a night temperature, or health advice.

## Weather and seasons {#methods-weather}

- **Question**: what is the usual weather, by month and season?
- **Method**: five years of hourly data for the simulations; ten full years for the site climate. A station is chosen by closeness, 100 m of height counting as 10 km, at most 60 km away. A "typical day" is the real day closest to the month’s average.
- **Missing data**: a monthly total counts only if every day was measured; at least 8 years out of 10 are needed, otherwise the value stays empty.
- **Measurements or model**: for the simulations, Météo-France measurements are read at once in Paris. Elsewhere the ERA5 model (grid of about 25 km) comes first, and a button reads the measurements. At Montsouris, ERA5 matches wind directions at 91 % but gives speeds 18 % too high (2020 to 2024).
- **Future climate**: « Le climat demain » shows a range of models per municipality, not a forecast for a year or for the parcel. « Un jour d’été en 2050 » shows one day of a single model at one station, without the heat stored by the city.

## Wind rose {#methods-wind-rose}

- **Question**: where does the wind come from, by season?
- **Method**: 16 sectors, speed classes; calm below 1 m/s. Paris-Montsouris measurements in Paris, ERA5 elsewhere, stated on screen.
- **Not to be used as**: the wind in the street.

## Wind between buildings {#methods-windfield}

- **Question**: where is the wind slowed or sped up at 1.50 m, and what does the project change?
- **Method**: mean flow equations on a grid (4 m cells), one-equation turbulence model; incoming wind after Eurocode EN 1991-1-4 (low town or dense city). The result is a ratio to the wind on open ground.
- **Not counted**: trees, slope, roof shape, balconies, peaks of gusts, rising warm air. A courtyard or passage under 8 m is poorly seen.
- **Error**: compared with three wind tunnel models (AIJ data). In the real district, 52 readings in 100 fall in the right class and 97 within one class; answering "slowed" everywhere would have given 54. A rise announced with the project was real 98 times in 100, but only one clear rise in two was seen; an announced drop was real only 2 times in 3: conclude nothing from it.
- **Not to be used as**: a wind study, or the value of one point.

The « Flux animés » (moving flows: wind above the roofs, vehicles, water) illustrate data or these calculations; the vehicles counted in the streets are drawn at 30 km/h, not measured.

## Sun on façades and roofs {#methods-facades}

- **Question**: how much sun, sky and energy does each wall, floor by floor, and each roof receive?
- **Method**: walls cut into floors and bays, roofs into squares, read at the middle of each cell; walls within 50 m of the parcel. Neighbours’ floors unknown: 3 m slices.
- **Assumptions**: as for sun hours; windows, balconies, overhangs unknown; a wall touching another building is not read.
- **Not to be used as**: the daylight of a dwelling, a right to sunlight, an electricity yield.

## Neighbouring roofs {#methods-roofs}

- **Question**: what shape are the roofs around?
- **Method**: inside each BD TOPO footprint, Polis finds flat faces in the 0.5 m LiDAR heights and straightens their directions on the walls. If the heights cannot be explained, the building stays a flat block, and this is said.
- **Error**: each roof states the share of its surface within 50 cm of the survey. Below 75 % the shape is called approximate.
- **Missing**: chimneys, dormers, lift housings, parapets; changes since the flight.
- **Not to be used as**: a surveyor’s measurement or a roofing take-off.

## Urban form and density {#methods-form}

- **Question**: how does the parcel’s block compare with its neighbours?
- **Method**: a block is a group of parcels that touch; floor area estimated as footprint × storeys (declared storeys, else eaves height divided by a median storey height from local buildings). "Built edge": a wall within 2 m of the boundary.
- **Limits**: outlines precise to 1 to 3 m; buildings with neither height nor storeys not counted.
- **Not to be used as**: a right to build. The neighbours’ density is neither a rule nor a capacity.

« Profils des rues » (street profiles) measures every 5 m, square to the centre line, the first wall on each side, its height, the trees and the slope. A width is given only if both sides exist.

## Views from a place {#methods-views}

- **Question**: what does an eye see standing (1.60 m) or sitting (1.20 m)?
- **Method**: rays all around among loaded buildings, trees and terrain, from 45° down to 45° up.
- **Limits**: a view may continue beyond the loaded area; a bare tree passes half of the view (assumption).
- **Not to be used as**: an opinion on visibility together with a monument, which is for the Architecte des Bâtiments de France.

## Trees {#methods-trees}

- **Question**: can trees be seen, what share of the ground is under canopy, how far is a park?
- **Merged sources**: city register, OpenStreetMap, tops seen by LiDAR alone (at least 4 m high; it may be a tall shrub). Trees of unknown size: marked, not counted.
- **Tree seen**: at least 2 of 5 points of its crown visible from one point of the façade, 1.60 m above the floor.
- **Park**: walk along the streets to the first place where a street touches the park.
- **Benchmark**: inspired by "3-30-300"; it is neither a French rule nor a PLU rule, and Polis adds nothing up.
- **Trees you plant**: kept apart from existing ones; a size not typed is assumed.

## Ground cover {#methods-ground}

- **Question**: what covers the parcel, the block and the 200 m around?
- **Method**: CoSIA classes counted on a 0.5 m grid. The ground under trees is not known; differences under 5 points between two years are not proven changes.
- **Your project areas** are typed by you and not checked: they are neither the footprint nor the open soil in the PLU sense. No infiltration is calculated.

## Rainwater {#methods-water}

- **Question**: which way does water run down the slope, and from where does it reach the parcel?
- **Method**: 2 m height grid up to 400 m, hollows filled to their spill, one direction per cell. The calculation is repeated 24 times with the survey error: solid line if the path returns in at least 80 % of cases.
- **Unknown**: sewers, gutters, kerbs, walls, passages, rain, infiltration, time, depth of water.
- **Not to be used as**: a flood map.

## Noise, air and risks {#methods-noise}

Polis does not calculate noise: it shows the producers’ strategic maps (calculated road noise, 4 m above ground, major roads and streets only). The value "at its loudest on the parcel" is the highest class touched. A blank does not mean quiet. Air is Airparif’s map, interpolated between square centres. Risks are the published zones, with no hazard calculation.

## Transport and walking {#methods-transport}

- **Stops**: straight-line distances in « Site » (500 m).
- **Walking time**: IGN, 4 km/h.
- **Frequency**: weekday average outside holidays, Île-de-France only; mean interval from 7 am to 7 pm.
- **« Vivre ici à pied »** (living here on foot): shortest way on IGN streets; 4 km/h for an adult, 3 km/h for a child or an older person (Polis’s choice). Slopes, lights and crossings not counted. No score.
- **« Le chemin à l’ombre »** (the shaded way): shortest walk to a stop, park or school, 1,000 m at most, and its shaded share hour by hour, cloudless sky. Outside the model: "not calculated". Not compared with photographs.

## Population and prices {#methods-people}

- Population: 200 m squares, those cut by the edge counted by their visible share. Values of the source year.
- Prices: median by cadastral section of sales of a single flat, 9 m² or more, between 1,000 and 30,000 €/m². Not a land price, a rent or a valuation.

## Terrain, slope and sections {#methods-terrain}

- **Height and slope**: heights every 2.5 m; a plane is fitted within 30 m of the centre. If the plane explains less than half of the relief, no slope direction is given.
- **Sections**: the A-B line cuts volumes, roofs and terrain; under buildings the ground is inferred.
- **Plan shadows**: exact for flat-roofed blocks, not drawn below 4° of sun.
- **DXF export**: real lengths near the origin, with the move to Lambert-93 and the largest offset written in the file.

## Earthworks and platforms {#methods-earth}

- **Question**: how much earth moves, and where is a wall needed, to set the building at this level?
- **Input**: IGN terrain, outline of the volumes on the ground and their level, parcel boundary, bank settings.
- **Method**: on a grid of 0.5 m (wider on a very large parcel), the ground is flat under and around the building, then rises or falls at the chosen slope until it meets the natural ground. Nothing changes outside the parcel. Where a bank cannot end before the boundary, or between two platforms, the remaining step is a wall; under 20 cm it is not counted.
- **Assumptions**: bank slopes proposed by Polis, to be checked by a teacher or a geotechnical engineer; the same soil everywhere; earth counted in place, without the swelling once it is dug; no foundations, basement or site access.
- **« Proposer »** (propose): tries many levels and keeps the best for earth and for walls. The building slides by 3 m and turns by 15° at most. The search goes step by step: a better place may exist.
- **Error**: IGN’s terrain does not see a low wall. Beside a wall, the grid can make dug and brought earth differ by a few per cent.
- **In the other calculations**: sun, water, sections and DXF take the finished ground « avec le projet » (with the project). For wind the ground is flat: walls and steps between platforms are not in it.
- **Not to be used as**: a quotation, a soil study, or proof of stability.

## Existing buildings {#methods-existing}

« Garder ou démolir ? » (keep or demolish) gathers the published values of each building, telling measured, declared, estimated and calculated apart. Estimated volume: footprint × eaves height, without attic or basement. Two sources that disagree are both shown. Polis gives no opinion.

## Placing field data {#methods-field}

- **Order**: position written in the file, else GPS track at the same time, else between neighbouring photos (10 minutes at most), else by hand.
- **Error**: each place says how it was found and how far it may be wrong; "estimated" between neighbours (walking assumed at 1.4 m/s).
- **Hand-drawn plan**: laid by 2 to 4 points without bending it; the offset tells the quality of the drawing.
- **Measures**: instruments are not calibrated; a phone’s sound level is easily wrong by 5 to 10 dB. A count holds for its few minutes.

## Site synthesis {#methods-synthesis}

« À retenir » (to remember) repeats in a few lines data shown elsewhere in the analysis, with no new calculation. What is missing or still loading says so. It is not a judgement on the site.

## Brief check {#methods-brief}

- **Input**: the brief, the rules you retained, the site facts.
- **Flags**: missing areas, or rooms larger than the target floor area; target height to be compared with, or above, the retained rule; use to be compared with the retained rule; municipality without a local plan (RNU); risks not retrieved or to study; slope above 15 %.
- **Asks** questions about what is not written.
- **Limit**: without a retained rule nothing is compared; no flag does not mean compliant. The target number of storeys is not compared. Polis does not say whether a use is allowed: it shows the words of the règlement beside your choice. If a local language model is running, it adds a comment; that text is not checked by the assistant’s guard.

## What if the assumption changes? {#methods-whatif}

The same map is calculated twice with a single difference: trees with or without leaves, another wind direction, measured roofs or flat blocks. The answer "flips" when the legend class changes and the difference reaches a threshold. It shows where to check; it does not give the likelihood of an assumption.

## Reading the règlement {#methods-plu}

1. Polis downloads the official file from the Géoportail de l’urbanisme and isolates the chapter of the zone. No pasted text and no other address is used to read a figure.
2. It searches the articles by topic and copies the passages, with article and page: no language model is used for quotes.
3. Figures, formulas or "non réglementé" (not regulated) are offered only in Paris and Nantes Métropole. Elsewhere the articles are shown to be read. A check of 16 zones in 16 towns had found 60 wrong figures in 166.
4. You confirm each rule. A kept rule is looked for again in the text: if the quote is no longer there, it is withdrawn and said.
5. A rule typed by hand needs article, page and exact quote, compared with the document (typographic signs and spaces are ignored). A scanned document cannot be checked: the note is used nowhere.

Without a source, the value is « non déterminé ». Scanned PDFs are not read. A heritage site with its own plan is not read with these rules. This is an aid to decision, not legal advice.

## The assistant’s guard {#methods-guard}

- Each sentence of the model is compared with what the tools returned. A figure not there, a rule not read, a quote not found, a maximum turned into a minimum, a verdict are withheld. For a rule, Polis writes the official text in place of the model’s words.
- A second reading by the model can only remove sentences. On the test sets, with one model, false sentences shown went from 10 to 1 and from 16 to 4 in 100. Other models: not measured. This reading is done by the model you chose, whatever the provider; if it fails, Polis says so and an invented rule may have remained.
- The conclusion drafted for the dossier is compared in the same way with a list of sourced facts.
- This check covers the assistant inside Polis. Answers written by Claude in its own program, linked to Polis by MCP, do not go through it.
- **It is a net, not a proof**: errors remain possible, and it cannot tell whether an extract applies to your project. Read the extract shown beside it.
