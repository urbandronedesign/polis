# Les sources de données

## Comment lire ce chapitre {#sources-read}

Chaque source est décrite par son producteur, ce que Polis y prend, sa date, sa licence et le crédit à citer, sa précision et ses limites. « À vérifier » signale un point que Polis n’établit pas lui-même : lisez la page du producteur avant de le citer.

- **Citer** : sur chaque document, nommez le producteur, le jeu de données, la licence et la date de consultation.
- **Licence Ouverte 2.0** (Etalab) : réutilisation libre en citant la source et sa date. [Texte](https://github.com/etalab/licence-ouverte/blob/master/LO.md)
- **ODbL** : citer la source ; une copie des données elles-mêmes (DXF, GeoJSON) reste sous ODbL. [Texte](https://opendatacommons.org/licenses/odbl/)
- **CC BY 4.0** : citer l’auteur. [Texte](https://creativecommons.org/licenses/by/4.0/)

> Une source qui ne répond pas donne « non récupéré ». Cela ne veut jamais dire qu’il n’y a rien.

## Fonds de carte et cartes anciennes {#sources-maps}

| Source | Producteur | Ce que Polis prend | Licence et crédit | Limites | Lien |
|---|---|---|---|---|---|
| Plan IGN et photos aériennes | IGN, Géoplateforme | Images de fond | Licence Ouverte 2.0, « IGN » | Date de la photo à vérifier | [cartes.gouv.fr](https://cartes.gouv.fr/cgu/) |
| Fond OpenStreetMap | OpenStreetMap | Images de fond | « © contributeurs OpenStreetMap », ODbL | Contribution de bénévoles | [Crédit](https://www.openstreetmap.org/copyright), [conditions des tuiles](https://operations.osmfoundation.org/policies/tiles/) |
| Cartes et photos anciennes | IGN (Cassini : BnF et IGN) | Cassini, état-major, 1950, photos 1949 à 2010 | Photos de 1950 à 1995 : Licence Ouverte 2.0. Autres couches : licence à vérifier | Cartes anciennes au calage approché : ne pas mesurer la parcelle. Photos assemblées sur plusieurs années | [Remonter le temps](https://remonterletemps.ign.fr) |

## Parcelle, zonage et règlement {#sources-rules}

### Cadastre {#sources-cadastre}

- Producteur : DGFiP, diffusé par l’IGN (API Carto et parcellaire express).
- Polis prend le contour, la référence et la surface des parcelles, et les bâtiments du cadastre.
- Licence Ouverte 2.0. Contours précis à 1 à 3 m environ : ce n’est pas un bornage de géomètre.
- Lien : [API Carto](https://apicarto.ign.fr/api/doc/), [cadastre.data.gouv.fr](https://cadastre.data.gouv.fr)

### Géoportail de l’urbanisme {#sources-gpu}

- Producteur : les communes et intercommunalités, sur le Géoportail de l’urbanisme (API Carto de l’IGN).
- Polis prend le document en vigueur, la zone, les prescriptions, les servitudes et le fichier du règlement.
- Licence Ouverte, d’après les conditions d’utilisation du site. [Conditions](https://www.geoportail-urbanisme.gouv.fr/cgu/)
- Limites : la publication n’est pas complète partout. Une absence de servitude se vérifie en mairie.
- Lien : [Géoportail de l’urbanisme](https://www.geoportail-urbanisme.gouv.fr)

### Paris et Nantes Métropole {#sources-local-plans}

- Ville de Paris : hauteurs, filets, secteurs et autres mentions des plans du PLU. Licence ODbL. La Ville les publie « sans valeur réglementaire » : à vérifier au plan. [opendata.paris.fr](https://opendata.paris.fr/pages/home/)
- Nantes Métropole : ce que le PLUm renvoie à ses documents graphiques. Licence Ouverte. [data.nantesmetropole.fr](https://data.nantesmetropole.fr)

> Polis n’énonce jamais une règle sans son texte officiel. Voir le chapitre sur les règles (PLU).

## Bâtiments, sol et hauteurs {#sources-ground}

| Source | Ce que Polis prend | Précision et limites | Lien |
|---|---|---|---|
| IGN, BD TOPO | Bâtiments, hauteurs, rues, eau | Contours à 1 à 3 m ; hauteur parfois absente | [BD TOPO](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-TOPO) |
| IGN, LiDAR HD | Altitudes, toits, végétation | Sol : environ 10 cm (annoncé par l’IGN). Date du vol variable | [LiDAR HD](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_NUAGES-DE-POINTS-LIDAR-HD) |
| IGN, RGE ALTI | Altitudes là où le LiDAR HD manque | Polis suppose 20 cm d’erreur | [RGE ALTI](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_RGE-ALTI) |
| IGN, CoSIA | Couverture du sol lue par un programme sur des photos d’été | Le sol sous les arbres n’est pas connu | [CoSIA](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_COSIA) |
| CSTB, BDNB (avec les diagnostics de l’ADEME) | Année, matériaux, niveaux, logements, classe énergétique des bâtiments de la parcelle | Valeurs déclarées ou estimées, millésime non indiqué par le service | [BDNB](https://bdnb.io) |
| BRGM, Banque du sous-sol et carte lithologique | Sondages à moins de 300 m, grande famille de roches | Carte au 1/1 000 000 ; licence non précisée par le service | [InfoTerre](https://infoterre.brgm.fr/) |

Licence Ouverte 2.0 pour l’IGN et la BDNB. Polis ne demande à la BDNB aucune information sur les propriétaires.

## Adresses, territoire et transports {#sources-transport}

| Source | Ce que Polis prend | Licence et crédit | Limites | Lien |
|---|---|---|---|---|
| Base Adresse Nationale (géocodage IGN) | Recherche d’adresses, numéros de rue | Licence Ouverte 2.0 | Seul un numéro est un lieu précis | [BAN](https://adresse.data.gouv.fr) |
| geo.api.gouv.fr | Communes et contours | Licence Ouverte 2.0 | | [API](https://geo.api.gouv.fr) |
| Île-de-France Mobilités | Arrêts, lignes, tracés, offre hebdomadaire hors vacances | Licence Ouverte 2.0 ou ODbL selon le jeu | Île-de-France seulement ; peut ne pas être à jour | [Portail](https://data.iledefrance-mobilites.fr) |
| OpenStreetMap (Overpass) | Arrêts hors Île-de-France, pistes cyclables, espaces verts, arbres | « © contributeurs OpenStreetMap », ODbL | Bénévoles : des objets peuvent manquer | [Overpass](https://overpass-api.de) |
| IGN, temps à pied | Zones à 5, 10 et 15 minutes | Licence Ouverte 2.0 | Allure fixe de 4 km/h | [Itinéraire](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/calcul-itineraire/) |
| Ville de Paris, comptages routiers | Véhicules par rue et par heure | ODbL | Données non livrées avec cette version : Polis le dit et n’anime aucun véhicule | [Comptages](https://opendata.paris.fr/explore/dataset/comptages-routiers-permanents/) |

## Population, vie quotidienne et prix {#sources-people}

### Population {#sources-population}

- INSEE, Filosofi, carrés de 200 m : 2021 à Paris et Nantes Métropole (publiées le 12/02/2026), 2015 ailleurs.
- Licence Ouverte 2.0. Les carrés de moins de 11 ménages le plus souvent sont estimés par l’INSEE.
- Lien : [INSEE](https://www.insee.fr/fr/statistiques/8735162)

### Équipements {#sources-facilities}

- INSEE, Base permanente des équipements, préparée pour Paris et Nantes Métropole. L’année et la date de publication sont affichées à l’écran.
- Parcs et arrêts : OpenStreetMap, avec la date de l’extrait.
- Licence Ouverte 2.0 (INSEE), ODbL (OpenStreetMap). Lien : [BPE](https://www.insee.fr/fr/statistiques/8217525)

### Prix des appartements {#sources-prices}

- DGFiP, Demandes de valeurs foncières géolocalisées (livraison d’octobre 2026, ventes 2023 à 2025) ; sections du cadastre Etalab de septembre 2026.
- Médiane par section, pour Paris et Nantes Métropole. Sous 11 ventes, aucun prix.
- Licence Ouverte 2.0. Il est interdit de s’en servir pour retrouver des personnes.
- Lien : [DVF](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees)

## Environnement {#sources-environment}

| Source | Ce que Polis prend | Date | Licence | Précision et limites | Lien |
|---|---|---|---|---|---|
| Airparif | Dioxyde d’azote, moyenne annuelle | Année affichée | ODbL | Calcul sur carrés de 12,5 m, Île-de-France | [Airparif](https://data-airparif-asso.opendata.arcgis.com) |
| Open-Meteo (modèle CAMS) | Indice de qualité de l’air et particules du jour | Du jour | CC BY 4.0 | Maille de plusieurs kilomètres | [Air](https://open-meteo.com/en/docs/air-quality-api) |
| DRIEAT Île-de-France | Bruit routier, Grand Paris | 2022 | Licence Ouverte 2.0 | Bruit calculé | [DRIEAT](https://www.drieat.ile-de-france.developpement-durable.gouv.fr) |
| Cerema | Bruit routier ailleurs ; zones climatiques locales | 2022 ; version du 10/12/2024 | Licence Ouverte 2.0 | Bruit national précis à 7 m environ | [CartaGene](https://cartagene.cerema.fr/portal/home/) |

Pour les arbres, Polis lit le registre de la ville quand il en connaît un, puis OpenStreetMap.

| Ville | Licence | Lien |
|---|---|---|
| Paris | ODbL | [Les arbres](https://opendata.paris.fr/explore/dataset/les-arbres/) |
| Lyon | Licence Ouverte 2.0 | [Arbres d’alignement](https://data.grandlyon.com/portail/fr/jeux-de-donnees/arbres-alignement-metropole-lyon/) |
| Bordeaux | Licence Ouverte | [Patrimoine arboré](https://opendata.bordeaux-metropole.fr/explore/dataset/ec_arbre_p/) |
| Nantes | Licence Ouverte | [Patrimoine arboré](https://data.nantesmetropole.fr/explore/dataset/244400404_patrimoine-arbore-nantes-metropole/) |
| Toulouse | Licence Ouverte 2.0 | [Arbres urbains](https://data.toulouse-metropole.fr/explore/dataset/arbres-urbains/) |
| Strasbourg | Licence Ouverte 2.0 | [Patrimoine arboré](https://data.strasbourg.eu/explore/dataset/patrimoine_arbore/) |
| Rennes | ODbL | [Arbres](https://data.rennesmetropole.fr/explore/dataset/arbre/) |

Les arbres privés manquent souvent.

## Risques {#sources-risks}

- **Géorisques** (État, BRGM) : risques recensés dans la commune, argiles, plans de prévention, nappes, cavités. Licence Ouverte 2.0.
- Études d’inondation, sols pollués, anciens sites, installations classées : les conditions générales de Géorisques annoncent la Licence Ouverte 2.0, sauf données signalées comme appartenant à un tiers. Polis n’a pas lu la licence de chaque jeu et écrit « licence à confirmer ». [Conditions](https://www.georisques.gouv.fr/cgu)
- **Ville de Paris** : zones du PLU de 2024 et caves inondées en 1910. ODbL.
- Argiles : carte au 1:50 000, non précise à la parcelle. La base des cavités est très incomplète.
- Toute carte de risque est indicative : à vérifier dans le document officiel.
- Lien : [Géorisques](https://www.georisques.gouv.fr)

## Météo et climat {#sources-weather}

### Stations Météo-France {#sources-meteofrance}

- Fichiers horaires et mensuels par département, et fiches des normales 1991-2020.
- Licence Ouverte. Une station n’est pas le site : au-delà de 60 km Polis ne la retient pas.
- Lien : [horaires](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires), [mensuelles](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-mensuelles)

### Modèle ERA5 {#sources-era5}

- Réanalyse ERA5 (Copernicus) servie par Open-Meteo : c’est un modèle, pas une mesure, sur une maille d’environ 25 km.
- CC BY 4.0. Le service gratuit est réservé à un usage non commercial.
- Lien : [documentation](https://open-meteo.com/en/docs/historical-weather-api), [conditions](https://open-meteo.com/en/terms)

### Climat futur {#sources-future}

- « Le climat demain » : Météo-France, Climadiag Commune (trajectoire TRACC), publié sur data.gouv.fr, Licence Ouverte. Indicateurs « en cours de revue » ; une valeur par commune, mailles de 8 km. [Méthode](https://drias-climat.fr/document/Rapport-TRACC-Partie1-V8-web-72DPI.pdf)
- « Un jour d’été en 2050 » : données prospectives de l’ADEME et de Météo-France, Licence Ouverte 2.0, prévues pour Paris et la Loire-Atlantique. Elles doivent être préparées à la main et ne sont pas livrées avec cette version : Polis le dit et ne montre aucune valeur. [Jeu de données](https://www.data.gouv.fr/datasets/donnees-climatiques-prospectives-france-2-7degc)

## Données préparées dans Polis {#sources-prepared}

Certaines données sont découpées à l’avance et livrées avec l’application : prix, population 2021, zones climatiques locales, limites de Paris et de Nantes Métropole, équipements, parcs et arrêts. Elles ont la date de leur préparation, pas celle du jour. Hors de Paris et de Nantes Métropole, elles n’existent pas ; pour la population, Polis montre alors les carrés de 2015.

## La vue réaliste de Google {#sources-google}

- Google, tuiles 3D photoréalistes, reçues par Cesium ion avec **votre** clé. Le crédit s’affiche à l’écran ; la date des images n’est pas indiquée.
- **Pour regarder seulement.** Ne pas mesurer, ne pas décalquer, ne pas recopier les bâtiments, ne pas copier l’image dans un document imprimé ou numérique, ne pas la placer à côté d’une autre carte.
- Vos volumes y sont posés sur les altitudes de l’IGN ; aucun calcul n’utilise les images de Google.
- Conditions : [Google](https://developers.google.com/maps/documentation/tile/policies), [Cesium](https://cesium.com/legal/terms-of-service/). Prix et quotas : voir le chapitre sur les connecteurs.

## Vos propres données {#sources-own}

Photos, croquis, comptages, entretiens, traces et fichiers joints sont des observations faites par des personnes, à un moment. Ce ne sont ni des mesures de producteur ni des règles. Vous en gardez la responsabilité, notamment pour les personnes visibles ou citées.

## Comment Polis économise les appels {#sources-saving}

- Les réponses des services publics sont gardées sur l’ordinateur qui fait tourner Polis, puis réutilisées : un jour pour le zonage et les servitudes, une semaine à un mois le plus souvent, un an pour le relief. Les réponses les moins utilisées sont effacées quand la réserve est pleine.
- Les questions sont posées pour un carré de terrain : les parcelles voisines partagent la réponse.
- Si un service est en panne, Polis montre sa réponse précédente avec sa date.
- Une réponse portant une clé n’est jamais gardée ; les cartes de fond, Google et l’assistant ne passent pas par cette réserve.
- Dans « Site », « Appels aux services » compte les appels faits et évités ; « Redemander aux services » oublie et relit.
- Dans l’application installée, « Fichier » puis « Mes données… » montre le dossier de vos données et la bibliothèque des projets.

## Ce qui sort sur internet {#sources-outbound}

| Quand | Ce qui part | Vers |
|---|---|---|
| Vous cherchez une adresse | Le texte tapé | IGN |
| Vous choisissez une parcelle | Sa position, son contour ou sa commune | Les services publics ci-dessus |
| Vous regardez une carte | La zone affichée | IGN ou OpenStreetMap |
| Climat futur | Le numéro de la commune | data.gouv.fr |
| Fond de carte d’un connecteur | La zone affichée et votre clé | Le service choisi |
| Vue réaliste | La zone regardée et votre clé | Cesium et Google |
| Assistant local | Rien, sauf une adresse que l’assistant cherche | IGN, pour cette adresse |
| Assistant sur internet | La question et ce que l’assistant lit du projet, après votre accord | Le fournisseur choisi |
| Application installée | Une recherche de nouvelle version à l’ouverture | GitHub |

Vos notes de terrain et votre synthèse ne partent vers un assistant distant qu’après un accord propre. Certaines demandes (météo, altitudes, voisinage) portent la position précise de la parcelle : traitez l’adresse d’un projet comme une information transmise à ces services.
