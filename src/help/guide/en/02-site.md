# The site

The « Site » step describes the place before any rule, brief or drawing. Sources and methods have their own chapters.

## Choosing a parcel {#site-parcel}

1. Type at least three characters in the address search (`Ctrl + K`), then choose from the list.
2. Or click a parcel on the map.

Polis looks up the parcel in the cadastre and its zoning, then loads the site data. They arrive one by one; « Chargement » (loading) is not a result.

Once a parcel is open, a click on the map does not change it: it reads the map at that point. To move to another parcel, click outside yours then « Étudier la parcelle à ce point » (study the parcel at this point), or search for an address.

Common mistake: after a click on the map, the search field keeps the old address. Trust the parcel number.

« Cadrer la parcelle » (frame the parcel) centres the map again. « Secteur » (area) shows the whole data square.

## The site panel {#site-panel}

The buttons « À retenir » (key points), « Climat » (climate), « Risques » (risks), « Terrain » (field) and « Export » jump to a part of the panel.

Boxes headed « À vérifier » (to check) flag what Polis could not control. Read them.

### Key points {#site-summary}

The site in a few lines: « Terrain » (land), « Relief », « Soleil » (sun), « Climat », « Vent » (wind), « Accès » (access), « Risques », « Protections », « Règles » (rules). Each line repeats data shown further down. The « Protections » line counts the heritage easements published for the parcel and says to check with the architecte des Bâtiments de France (state heritage architect). None published does not mean no protection.

Above it, « Prévoir d’abord » (predict first) offers « Cacher les chiffres et prévoir » (hide the figures and predict; see [your predictions](#field-predict)).

### The site data {#site-data}

| Part | What you see | What it is not |
|---|---|---|
| « Ensoleillement (calculé) » (sunshine, calculated) | Sun height at noon and day length, summer and winter | The shadows of buildings |
| « Air » | European air quality index and particles, from a model | A measurement at the address |
| « Topographie » | Altitude, mean slope over 60 m, aspect | A surveyor’s survey |
| « Risques » | Risks recorded for the commune (municipality), clay soils | A diagnosis of the parcel |
| « Transport » | Stops within 500 m, with distance | Timetables |
| « Appels aux services » (calls to services) | How many requests Polis made; « Redemander aux services » (ask the services again) | Site data |

Data marked « non récupéré » (not retrieved) means the service did not answer. It never means « nothing here ».

Clicking a line tied to the map shows the matching layer.

### Climate and wind {#site-climate}

« Climat par saison » (climate by season) rests on measurements from a Météo-France station, whose name and distance are written. Choose « Année » (year) or a season. You see a sentence, a table with the normal, charts, and tables by month or hour. Hour-by-hour temperature is read for Paris only.

The wind rose shows where the wind comes from. « Voir les graphiques en grand » (see the charts large), or the « Climat » tab under the map, opens the charts at the bottom.

A station measures air in open ground. In town it is warmer, especially at night, and the wind in a street differs from the rose.

### The climate tomorrow {#site-future}

The « Le climat demain » section shows model projections for the whole commune, towards 2030 to 2100: the spread between models and their middle. Read « À savoir avant de l’utiliser » (know this before using it). It is neither a forecast for a date nor a value for the parcel.

### Next steps and export {#site-next}

Further down: the [field survey](#field-open) and [your synthesis](#field-synthesis), then « Étape suivante : les règles » (next step: the rules). The « Export » part opens « Dossier d’analyse : conclusion et mise en page… » (analysis file: conclusion and layout), « Exporter l’analyse en PDF » (export the analysis as PDF), « Markdown » and « Cartes pour planches » (maps for boards).

Under the map, a line of key facts sums up the parcel. Touch a fact to read its detail.

## The site analyses {#site-analyses}

The analyses colour the model. They are in the « Volume » step: list « Analyses du site » (site analyses), then « Choisir une analyse… » (choose an analysis). The workshop asks whose project it is if the parcel already has work.

Nothing is calculated before you ask. Only one analysis colours the model at a time (except water and its drops). If a map is no longer up to date, calculate again. « Retirer de la maquette » (remove from the model) takes it off.

These are calculations by Polis or published data, to compare and understand. None replaces a visit or a study.

### Wind and water {#site-wind-water}

| Analysis | Action | Result and limits |
|---|---|---|
| « Vent, eau et transports en mouvement » (wind, water and transport in motion) | Choose a flow | See [the animated flows](#maps-particles) |
| « Vent entre les immeubles » (wind between buildings) | Choose a direction, « Calculer le vent dans les rues » | Where wind speeds up or slows down, at 1.50 m. Approximate, not a wind study; trees and roofs not counted |
| « Où va l’eau » (where the water goes) | « Montrer le chemin de l’eau » | Paths from the slope and buildings. Gutters and sewers unknown. Dashes: less certain line |

### Sun and views {#site-sun-views}

| Analysis | Action | Result and limits |
|---|---|---|
| « Ce qu’on voit d’ici » (what you see from here) | « Choisir un point » or « Sol libre de la parcelle » (open ground of the parcel) | All-round view and plan of what an eye sees; « Enregistrer le plan (SVG, A4) ». Unknown beyond the model |
| « Soleil sur les façades » (sun on façades) | « Montrer sur la maquette » (show on the model) | Possible sun, sky light and energy, wall by wall. Windows unknown |
| « Soleil sur les toits » (sun on roofs) | « Montrer sur la maquette » | Light received by roofs. Calculated by Polis |
| « Le chemin à l’ombre » (the shaded way) | « Un arrêt » (a stop), « Un parc » or « Une école » (a school), « Chercher le chemin » | Share of the walk in shade, per hour. « Non calculé » (not calculated) does not mean in the sun |
| « Un jour d’été en 2050 » (a summer day in 2050) | « Ouvrir la journée » | A hot day from a model at one station; Paris and Loire-Atlantique. Not the site; without prepared data, no value |
| « Et si l’hypothèse change ? » (what if the assumption changes?) | « Calculer les deux cartes » | Two maps with a single different assumption, to see where the answer flips |

### District and streets {#site-district}

| Analysis | Action | Result and limits |
|---|---|---|
| « La forme du quartier » (shape of the district) | « Mesurer les îlots » | Ground covered, storeys, floor area per block. Describes what exists, not a right to build |
| « Profils des rues » (street profiles) | « Mesurer les rues » | Width, heights, trees and slope every 5 m. Dashes: uncertain measure |
| « Vivre ici à pied » (living here on foot) | « Chercher autour » | Places 5, 10 and 15 minutes away along streets. A place missing from the source may exist |
| « Garder ou démolir ? » (keep or demolish?) | « Ouvrir les fiches » | Facts on buildings, then your answers; « Imprimer la fiche A4 ». Polis gives no opinion |

### Ground, plants and survey {#site-ground}

| Analysis | Action | Result and limits |
|---|---|---|
| « Sol et plantes » (ground and plants) | « Montrer le sol et les plantes » | Buildings, sealed ground, plants, trees. Read from aerial photos, to be checked. Not « pleine terre » (open soil) as the PLU means it |
| « Arbres vus, couvert, parc » (trees seen, canopy, park) | Touch a neighbour’s façade or draw a project | Trees seen, canopy, nearest park (parks prepared for Paris and Nantes). Private trees may be missing |
| « Relevé de terrain » (field survey) | « Poser sur la maquette » | Your observations on the model, by hour. They are not official measurements |
