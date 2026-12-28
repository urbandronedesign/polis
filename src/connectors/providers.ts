/**
 * Providers a person may have an account with. Prices and conditions were read on their own pages on `CHECKED`; they change:
 * the screen gives the date and the link. The addresses take the key at `{key}` (background.ts).
 */

export const CHECKED = '28 décembre 2026';
export type Credit = [text: string, href: string];
export interface Style { id: string; name: string; tiles: string; photo?: true; credit?: Credit[] }
export interface Provider {
  id: string;
  name: string;
  what: string;
  /** What is free, as the provider says it. */
  free: string;
  /** Conditions a student must know. */
  note: string;
  /** Whether a bank card is asked for: past the free part, one may pay. */
  card: 'non' | 'oui' | 'à vérifier';
  /** Images a month within the free part, for the counter; the first limit is half of it. */
  images: number;
  signup: string;
  pricing: string;
  /** How the key looks, said in the field. */
  hint: string;
  size: 256 | 512;
  maxzoom: number;
  credit: Credit[];
  /** The provider's own logo, where its conditions ask for it on the map. */
  logo?: 'mapbox' | 'maptiler';
  styles: Style[];
  /** The person's own map, drawn on the provider's site. */
  own?: { label: string; example: string; read(text: string): string | null; tiles(id: string): string };
  /** This service gives its images whatever the key: a wrong key cannot be seen. */
  mute?: true;
  /** What is wrong with this key, or null. */
  check(key: string): string | null;
}

const OSM: Credit = ['© contributeurs OpenStreetMap', 'https://www.openstreetmap.org/copyright'];
const fine = () => null;

const mapbox = (id: string) => `https://api.mapbox.com/styles/v1/${id}/tiles/512/{z}/{x}/{y}?access_token={key}`;
const maptiler = (id: string, ext = 'png') => `https://api.maptiler.com/maps/${id}/256/{z}/{x}/{y}.${ext}?key={key}`;
const esri = (id: string) => `https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/${id}/static/tile/{z}/{y}/{x}?token={key}`;
const stadia = (id: string) => `https://tiles.stadiamaps.com/tiles/${id}/{z}/{x}/{y}.png?api_key={key}`;
const forest = (id: string) => `https://api.thunderforest.com/${id}/{z}/{x}/{y}.png?apikey={key}`;
const tomtom = (id: string) => `https://api.tomtom.com/map/1/tile/${id}/main/{z}/{x}/{y}.png?key={key}`;
const carto = (id: string) => `https://basemaps.cartocdn.com/${id}/{z}/{x}/{y}.png?key={key}`;
const geoapify = (id: string) => `https://maps.geoapify.com/v1/tile/${id}/{z}/{x}/{y}.png?apiKey={key}`;
const here = (kind: string, style: string, format: string) => `https://maps.hereapi.com/v3/${kind}/mc/{z}/{x}/{y}/${format}?style=${style}&size=512&apiKey={key}`;

const MAXAR: Credit[] = [['© Maxar', 'https://www.maxar.com/']];

export const PROVIDERS: Provider[] = [
  {
    id: 'mapbox', name: 'Mapbox', what: 'Satellite, rues, relief, et vos propres cartes dessinées dans Mapbox Studio',
    free: '200 000 images de carte par mois', card: 'à vérifier', images: 200_000,
    note: 'Au-delà, Mapbox facture. Le logo et les crédits restent sur la carte.',
    signup: 'https://account.mapbox.com/access-tokens/', pricing: 'https://www.mapbox.com/pricing',
    hint: 'Jeton public, il commence par « pk. »', size: 512, maxzoom: 22, logo: 'mapbox',
    credit: [['© Mapbox', 'https://www.mapbox.com/'], OSM, ['Améliorer cette carte', 'https://apps.mapbox.com/feedback/']],
    styles: [
      { id: 'satellite-streets-v12', name: 'Satellite et rues', tiles: mapbox('mapbox/satellite-streets-v12'), photo: true, credit: MAXAR },
      { id: 'satellite-v9', name: 'Satellite', tiles: mapbox('mapbox/satellite-v9'), photo: true, credit: MAXAR },
      { id: 'streets-v12', name: 'Rues', tiles: mapbox('mapbox/streets-v12') },
      { id: 'outdoors-v12', name: 'Relief et chemins', tiles: mapbox('mapbox/outdoors-v12') },
      { id: 'light-v11', name: 'Clair', tiles: mapbox('mapbox/light-v11') },
      { id: 'dark-v11', name: 'Sombre', tiles: mapbox('mapbox/dark-v11') },
    ],
    own: {
      label: 'Votre carte Mapbox Studio', example: 'mapbox://styles/nom/identifiant',
      read: (t) => /^(?:mapbox:\/\/styles\/)?([\w-]{1,60}\/[\w-]{1,60})$/.exec(t.trim())?.[1] ?? null, tiles: mapbox,
    },
    check: (k) => (k.startsWith('sk.') ? 'Ceci est un jeton secret (« sk. »), trop puissant pour Polis : il n’a pas été gardé. Prenez le jeton public, qui commence par « pk. ».'
      : /^pk\.[\w-]+\.[\w-]+$/.test(k) ? null : 'Un jeton public Mapbox commence par « pk. » et contient deux points.'),
  },
  {
    id: 'maptiler', name: 'MapTiler', what: 'Rues, satellite, topographie, et vos propres cartes',
    free: '100 000 demandes et 5 000 sessions par mois', card: 'non', images: 100_000,
    note: 'Offre gratuite réservée à un usage non commercial, avec le logo sur la carte. Impression jusqu’au format A4.',
    signup: 'https://cloud.maptiler.com/account/keys/', pricing: 'https://www.maptiler.com/cloud/pricing/',
    hint: 'Une suite de lettres et de chiffres', size: 256, maxzoom: 20, logo: 'maptiler',
    credit: [['© MapTiler', 'https://www.maptiler.com/copyright/'], OSM],
    styles: [
      { id: 'streets-v4', name: 'Rues', tiles: maptiler('streets-v4') },
      { id: 'satellite', name: 'Satellite', tiles: maptiler('satellite', 'jpg'), photo: true },
    ],
    own: { label: 'Votre carte MapTiler', example: 'identifiant de la carte', read: (t) => /^[\w-]{3,60}$/.exec(t.trim())?.[0] ?? null, tiles: maptiler },
    check: fine,
  },
  {
    id: 'arcgis', name: 'ArcGIS (Esri)', what: 'Imagerie, rues et topographie d’Esri',
    free: '2 000 000 d’images de carte par mois', card: 'à vérifier', images: 2_000_000,
    note: 'Compte « ArcGIS Location Platform ». La clé doit avoir le droit d’utiliser les fonds de carte (basemaps).',
    signup: 'https://location.arcgis.com/', pricing: 'https://location.arcgis.com/pricing/',
    hint: 'Clé API, longue suite de caractères', size: 512, maxzoom: 22,
    credit: [['Powered by Esri', 'https://www.esri.com/']],
    styles: [
      { id: 'imagery', name: 'Imagerie', tiles: esri('imagery'), photo: true, credit: [['Esri, Maxar, Earthstar Geographics, GIS User Community', 'https://www.esri.com/en-us/legal/terms/data-attributions']] },
      { id: 'streets', name: 'Rues', tiles: esri('streets'), credit: [['Esri, TomTom, Garmin, FAO, NOAA, USGS, GIS User Community', 'https://www.esri.com/en-us/legal/terms/data-attributions'], OSM] },
      { id: 'topographic', name: 'Topographie', tiles: esri('topographic'), credit: [['Esri, TomTom, Garmin, FAO, NOAA, USGS, GIS User Community', 'https://www.esri.com/en-us/legal/terms/data-attributions'], OSM] },
      { id: 'light-gray', name: 'Gris clair', tiles: esri('light-gray'), credit: [['Esri, TomTom, Garmin, FAO, NOAA, USGS, GIS User Community', 'https://www.esri.com/en-us/legal/terms/data-attributions'], OSM] },
    ],
    check: fine,
  },
  {
    id: 'here', name: 'HERE', what: 'Rues, satellite, adresses',
    free: '30 000 images de carte par mois', card: 'oui', images: 30_000,
    note: 'Une carte bancaire est demandée à l’inscription : au-delà de la part gratuite, HERE facture.',
    signup: 'https://platform.here.com/', pricing: 'https://www.here.com/get-started/pricing',
    hint: 'Clé « API Key »', size: 512, maxzoom: 20,
    credit: [['© HERE', 'https://legal.here.com/terms/general-content-supplier/terms-and-notices/']],
    styles: [
      { id: 'explore.day', name: 'Rues', tiles: here('base', 'explore.day', 'png8') },
      { id: 'satellite.day', name: 'Satellite', tiles: here('background', 'satellite.day', 'jpeg'), photo: true },
    ],
    check: fine,
  },
  {
    id: 'tomtom', name: 'TomTom', what: 'Rues, de jour et de nuit',
    free: '200 000 images de carte par mois', card: 'non', images: 200_000, note: 'Crédits affichés sur la carte.',
    signup: 'https://developer.tomtom.com/user/me/apps', pricing: 'https://developer.tomtom.com/pricing',
    hint: 'Clé « API key »', size: 256, maxzoom: 22, credit: [['© TomTom', 'https://www.tomtom.com/']],
    styles: [{ id: 'basic', name: 'Rues', tiles: tomtom('basic') }],
    check: fine,
  },
  {
    id: 'stadia', name: 'Stadia Maps', what: 'Fonds doux, et les cartes dessinées par Stamen (encre, relief)',
    free: '200 000 crédits par mois ; une image de carte en coûte 1', card: 'non', images: 200_000,
    note: 'Offre gratuite sans usage commercial. L’impression demande une licence à part.',
    signup: 'https://client.stadiamaps.com/signup/', pricing: 'https://stadiamaps.com/pricing/',
    hint: 'Clé « API key »', size: 256, maxzoom: 20, mute: true,
    credit: [['© Stadia Maps', 'https://stadiamaps.com/'], ['© OpenMapTiles', 'https://openmaptiles.org/'], OSM],
    styles: [
      { id: 'alidade_smooth', name: 'Doux', tiles: stadia('alidade_smooth') },
      { id: 'stamen_toner', name: 'Encre (Stamen Toner)', tiles: stadia('stamen_toner'), credit: [['© Stamen Design', 'https://stamen.com/']] },
      { id: 'stamen_terrain', name: 'Relief (Stamen Terrain)', tiles: stadia('stamen_terrain'), credit: [['© Stamen Design', 'https://stamen.com/']] },
    ],
    check: fine,
  },
  {
    id: 'thunderforest', name: 'Thunderforest', what: 'Transports, vélo, paysage, à partir d’OpenStreetMap',
    free: '150 000 images de carte par mois', card: 'à vérifier', images: 150_000, note: 'Crédits affichés sur la carte, imprimée ou non.',
    signup: 'https://manage.thunderforest.com/', pricing: 'https://www.thunderforest.com/pricing/',
    hint: 'Clé de 32 caractères', size: 256, maxzoom: 22, credit: [['Maps © Thunderforest', 'https://www.thunderforest.com/'], OSM],
    styles: [
      { id: 'transport', name: 'Transports', tiles: forest('transport') },
      { id: 'cycle', name: 'Vélo', tiles: forest('cycle') },
      { id: 'landscape', name: 'Paysage', tiles: forest('landscape') },
      { id: 'atlas', name: 'Atlas', tiles: forest('atlas') },
    ],
    check: fine,
  },
  {
    id: 'carto', name: 'CARTO', what: 'Fonds discrets, faits pour porter des données',
    free: '5 000 000 d’images par mois pour un usage non commercial', card: 'non', images: 5_000_000, note: 'L’enseignement est cité parmi les usages gratuits.',
    signup: 'https://carto.com/basemaps', pricing: 'https://carto.com/basemaps',
    hint: 'Clé de fond de carte', size: 256, maxzoom: 20, mute: true, credit: [OSM, ['© CARTO', 'https://carto.com/attribution/']],
    styles: [
      { id: 'light_all', name: 'Positron, clair', tiles: carto('light_all') },
      { id: 'dark_all', name: 'Dark Matter, sombre', tiles: carto('dark_all') },
      { id: 'voyager', name: 'Voyager', tiles: carto('rastertiles/voyager') },
    ],
    check: fine,
  },
  {
    id: 'geoapify', name: 'Geoapify', what: 'Fonds OpenStreetMap',
    free: '3 000 crédits par jour, soit 12 000 images de carte', card: 'non', images: 360_000, note: 'La part gratuite se compte par jour ; le compteur de Polis se compte par mois.',
    signup: 'https://myprojects.geoapify.com/', pricing: 'https://www.geoapify.com/pricing/',
    hint: 'Clé de 32 caractères', size: 256, maxzoom: 20, credit: [['Powered by Geoapify', 'https://www.geoapify.com/'], ['© OpenMapTiles', 'https://openmaptiles.org/'], OSM],
    styles: [
      { id: 'osm-bright', name: 'Rues', tiles: geoapify('osm-bright') },
      { id: 'positron', name: 'Clair', tiles: geoapify('positron') },
    ],
    check: fine,
  },
];

export const providerById = (id: string): Provider | undefined => PROVIDERS.find((p) => p.id === id);
