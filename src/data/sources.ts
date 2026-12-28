/**
 * The public services whose answers Polis keeps and shares (server/sources). The one list of them: the page asks the
 * local server for these addresses and no others, and the server fetches nothing outside it.
 *
 * Never here: Google, Cesium, a language model, map tiles, or anything asked with a key. Nor a file its owner closes to
 * programs: insee.fr/robots.txt refuses its .csv, .xls and .zip, so those come from data.gouv.fr or a prepared extract.
 */

const DAY = 24 * 3_600_000;
const MB = 1024 * 1024;

export interface Service {
  id: string;
  /** For the readout. */
  name: string;
  licence: string;
  /** Exact origins. Several: the same data on several servers, asked in turn. */
  origins: string[];
  /** Whole path, and what the query must hold when one address serves many things. */
  path: RegExp;
  query?: RegExp;
  post?: true;
  /** Kinds of content accepted. A web page never is: closed services answer with one. */
  types: RegExp;
  /** How long before asking again. */
  keep: number;
  /** Heaviest answer accepted. */
  most: number;
  /** Read by parts (`Range: bytes=a-b`), and only so: `most` is then the heaviest part. */
  parts?: true;
  /** Requests at the same time, for one server. */
  together: number;
  /** Not tied to one parcel: goes on when the person chooses another. */
  common?: true;
  /** What the person typed is in the address: only its fingerprint is written down. */
  discreet?: true;
  /** Needed to open a parcel: never waits behind the rest. */
  first?: true;
}

const JSON_ONLY = /^application\/(?:[\w.-]+\+)?json/;
const LO = 'Licence Ouverte 2.0';
const ODS = /^\/api\/explore\/v2\.1\/catalog\/datasets\/[\w@.-]+(?:\/(?:records|exports\/(?:geo)?json))?$/;
const APICARTO = 'https://apicarto.ign.fr';
const GEOPF = 'https://data.geopf.fr';

export const SERVICES: Service[] = [
  { id: 'bdnb', name: 'Bâtiments (CSTB, BDNB)', licence: LO, origins: ['https://api.bdnb.io'], path: /^\/v1\/bdnb\/donnees\/(?:rel_batiment_groupe_parcelle|batiment_groupe_complet)$/, query: /^(?!.*(?:siren|proprietaire|personne)).*(?:^|&)select=\w/, types: JSON_ONLY, keep: 90 * DAY, most: 2 * MB, together: 1 },
  { id: 'cadastre', name: 'Cadastre (IGN, API Carto)', licence: LO, origins: [APICARTO], path: /^\/api\/cadastre\/parcelle$/, types: JSON_ONLY, keep: 30 * DAY, most: 20 * MB, together: 4, first: true },
  // One day, as before: a revised document must be seen the next day.
  { id: 'gpu', name: 'Géoportail de l’urbanisme (API Carto)', licence: LO, origins: [APICARTO], path: /^\/api\/gpu\/(?:municipality|document|zone-urba|secteur-cc|prescription-(?:surf|lin|pct)|assiette-sup-[slp])$/, post: true, types: JSON_ONLY, keep: DAY, most: 60 * MB, together: 4, first: true },
  { id: 'adresse', name: 'Adresses (BAN, IGN)', licence: LO, origins: [GEOPF], path: /^\/geocodage\/(?:search|reverse)$/, types: JSON_ONLY, keep: 7 * DAY, most: MB, together: 6, discreet: true, first: true },
  { id: 'sup', name: 'Servitudes (Géoportail de l’urbanisme)', licence: LO, origins: [GEOPF], path: /^\/wfs\/ows$/, query: /(?:^|&)typenames=wfs_sup:assiette_sup_[slp](?:&|$)/i, types: JSON_ONLY, keep: DAY, most: 60 * MB, together: 6 },
  { id: 'bdtopo', name: 'Bâtiments, rues, eau (IGN, BD TOPO)', licence: LO, origins: [GEOPF], path: /^\/wfs\/ows$/, query: /(?:^|&)typenames=(?:BDTOPO_V3:\w+|IGNF_LIDAR-HD_METADONNEE:metadata|ORTHOIMAGERY\.ORTHOPHOTOS\.[\w.-]+:graphe_bdortho)(?:&|$)/i, types: JSON_ONLY, keep: 30 * DAY, most: 80 * MB, together: 6 },
  { id: 'parcellaire', name: 'Plan cadastral (IGN, parcellaire express)', licence: LO, origins: [GEOPF], path: /^\/wfs\/ows$/, query: /(?:^|&)typenames=CADASTRALPARCELS\.PARCELLAIRE_EXPRESS:(?:parcelle|batiment)(?:&|$)/i, types: JSON_ONLY, keep: 30 * DAY, most: 20 * MB, together: 6 },
  { id: 'carreaux', name: 'Population par carreaux (INSEE, IGN)', licence: LO, origins: [GEOPF], path: /^\/wfs\/ows$/, query: /(?:^|&)typenames=INSEE\.FILOSOFI\.INDICATORS:carreaux_200m(?:&|$)/i, types: JSON_ONLY, keep: 30 * DAY, most: 20 * MB, together: 6 },
  { id: 'carreaux-2021', name: 'Population par carreaux 2021 (copie sur data.gouv.fr)', licence: LO, origins: ['https://static.data.gouv.fr'], path: /^\/resources\/revenus-pauvrete-et-niveau-de-vie-[\w-]+\/[\d-]+\/carreaux-200m-met-[\w-]+\.parquet$/, types: /^(?:application\/(?:octet-stream|vnd\.apache\.parquet)|binary\/octet-stream)/, keep: 365 * DAY, most: 8 * MB, parts: true, together: 3 },
  { id: 'relief', name: 'Relief, toits, sol (IGN, LiDAR HD et CoSIA)', licence: LO, origins: [GEOPF], path: /^\/wms-r\/wms$/, query: /(?:^|&)layers=(?:IGNF_LIDAR-HD_[\w.-]+|IGNF_COSIA_[\d-]+|ELEVATION\.ELEVATIONGRIDCOVERAGE\.HIGHRES)(?:&|$)/i, types: /^image\/(?:x-bil|png)/, keep: 365 * DAY, most: 60 * MB, together: 6 },
  { id: 'marche', name: 'Temps à pied (IGN)', licence: LO, origins: [GEOPF], path: /^\/navigation\/isochrone$/, types: JSON_ONLY, keep: 30 * DAY, most: 5 * MB, together: 4 },
  { id: 'paris', name: 'Ville de Paris, open data', licence: 'ODbL', origins: ['https://opendata.paris.fr'], path: ODS, types: JSON_ONLY, keep: 7 * DAY, most: 60 * MB, together: 6 },
  { id: 'nantes', name: 'Nantes Métropole, open data', licence: LO, origins: ['https://data.nantesmetropole.fr'], path: ODS, types: JSON_ONLY, keep: 7 * DAY, most: 60 * MB, together: 6 },
  { id: 'idfm', name: 'Île-de-France Mobilités', licence: 'Licence Ouverte 2.0 ou ODbL, selon le jeu', origins: ['https://data.iledefrance-mobilites.fr'], path: ODS, types: JSON_ONLY, keep: 7 * DAY, most: 60 * MB, together: 4 },
  { id: 'communes', name: 'Découpage administratif', licence: LO, origins: ['https://geo.api.gouv.fr'], path: /^\/communes(?:\/\w{5})?$/, types: JSON_ONLY, keep: 30 * DAY, most: 10 * MB, together: 4 },
  { id: 'georisques', name: 'Géorisques', licence: LO, origins: ['https://georisques.gouv.fr'], path: /^\/api\/v1\/(?:gaspar\/risques|rga)$/, types: JSON_ONLY, keep: 30 * DAY, most: 10 * MB, together: 2 },
  { id: 'brgm', name: 'Cartes des risques (BRGM)', licence: LO, origins: ['https://mapsref.brgm.fr'], path: /^\/wxs\/georisques\/(?:risques|georisques_dl)$/, types: /^(?:application\/json|text\/xml|application\/(?:[\w.-]+\+)?xml|image\/(?:svg\+xml|png))/, keep: 30 * DAY, most: 60 * MB, together: 3 },
  { id: 'bruit', name: 'Bruit, Grand Paris (DRIEAT)', licence: LO, origins: ['https://ogc.geo-ide.developpement-durable.gouv.fr'], path: /^\/wxs$/, query: /^map=\/opt\/data\/stack\/mapfiles\/[\w./-]+\.internet\.map&/, types: /^(?:text|application)\/(?:[\w.-]+\+)?xml/, keep: 30 * DAY, most: 60 * MB, together: 3 },
  { id: 'cerema', name: 'Bruit et zones climatiques (Cerema)', licence: LO, origins: ['https://cartagene.cerema.fr'], path: /^\/server\/rest\/services\/Hosted\/(?:n_bruit_\w+|l_lcz_spot_\w+)\/MapServer\/tile\/\d+\/\d+\/\d+$/, types: /^image\/png/, keep: 30 * DAY, most: MB, together: 4 },
  { id: 'climat-demain', name: 'Climat de demain (Météo-France, data.gouv.fr)', licence: LO, origins: ['https://tabular-api.data.gouv.fr'], path: /^\/api\/resources\/[\da-f-]{36}\/data\/$/, query: /(?:^|&)geocode_commune__exact=\w{5}(?:&|$)/, types: JSON_ONLY, keep: 30 * DAY, most: MB, together: 4 },
  { id: 'airparif', name: 'Qualité de l’air (Airparif)', licence: 'ODbL', origins: ['https://namek.airparif.fr'], path: /^\/geoserver\/Moyenne_annuelle\/ows$/, types: /^text\/plain/, keep: 30 * DAY, most: 20 * MB, together: 2 },
  { id: 'osm', name: 'OpenStreetMap (Overpass)', licence: 'ODbL', origins: ['https://overpass-api.de', 'https://overpass.kumi.systems'], path: /^\/api\/interpreter$/, post: true, types: JSON_ONLY, keep: 7 * DAY, most: 60 * MB, together: 2 },
  { id: 'era5', name: 'Météo modélisée (Open-Meteo, ERA5)', licence: 'CC BY 4.0', origins: ['https://archive-api.open-meteo.com'], path: /^\/v1\/archive$/, types: JSON_ONLY, keep: 30 * DAY, most: 20 * MB, together: 2 },
  { id: 'air', name: 'Air du jour (Open-Meteo, CAMS)', licence: 'CC BY 4.0', origins: ['https://air-quality-api.open-meteo.com'], path: /^\/v1\/air-quality$/, types: JSON_ONLY, keep: 3 * DAY, most: MB, together: 2 },
  { id: 'meteo-liste', name: 'Liste des fichiers météo (data.gouv.fr)', licence: LO, origins: ['https://www.data.gouv.fr'], path: /^\/api\/2\/datasets\/donnees-climatologiques-de-base-(?:horaires|mensuelles)\/resources\/$/, types: JSON_ONLY, keep: 7 * DAY, most: 5 * MB, together: 2, common: true },
  // The hourly file of a département weighs 10 to 80 MB.
  { id: 'meteo', name: 'Météo-France, stations', licence: LO, origins: ['https://meteofrance.s3.sbg.io.cloud.ovh.net'], path: /^\/data\/synchro_ftp\/(?:REF_STATION\/[\w.-]+|BASE\/(?:HOR|MENS)\/[\w.-]+\.csv\.gz)$/, types: /^(?:application\/(?:x-)?gzip|application\/(?:octet-stream|geo\+json|json)|binary\/octet-stream|text\/(?:csv|plain))/, keep: 30 * DAY, most: 150 * MB, together: 2, common: true },
];

/** Names of the local relays (server/proxy.ts) of the same services. */
const RELAYS: [prefix: string, origin: string][] = [
  ['/api/apicarto/', APICARTO], ['/api/geocode/', GEOPF], ['/api/alti/', GEOPF],
  ['/api/georisques/', 'https://georisques.gouv.fr'], ['/api/overpass/', 'https://overpass-api.de'], ['/api/overpass-fallback/', 'https://overpass.kumi.systems'],
  ['/api/openmeteo-archive/', 'https://archive-api.open-meteo.com'], ['/api/openmeteo-air/', 'https://air-quality-api.open-meteo.com'],
];
/** The service's own address, whether the page wrote it or the relay's. */
export function realAddress(address: string, page = 'http://localhost/'): URL | null {
  if (!URL.canParse(address, page)) return null;
  const u = new URL(address, page);
  if (u.origin !== new URL(page).origin) return u;
  const relay = RELAYS.find(([prefix]) => u.pathname.startsWith(prefix));
  return relay ? new URL(`${relay[1]}${u.pathname.slice(relay[0].length - 1)}${u.search}${u.hash}`) : null;
}

/** An address that carries a key is never kept, whoever it is for. */
const KEYED = /(?:^|&)[^=&]*(?:key|token|secret|passw|signature|credential|auth)[^=&]*=/i;
/** The service an address belongs to, or null: not one of the list. */
export function serviceOf(u: URL, method = 'GET'): Service | null {
  if (u.username || u.password || u.href.length > 60_000) return null;
  let query: string;
  try { query = decodeURIComponent(u.search.slice(1).replace(/\+/g, ' ')); } catch { return null; }
  if (KEYED.test(u.search.slice(1)) || KEYED.test(query)) return null;
  return SERVICES.find((s) => s.origins.includes(u.origin) && s.path.test(u.pathname) && (!s.query || s.query.test(query)) && (method === 'GET' || (method === 'POST' && !!s.post))) ?? null;
}

/** "bytes=0-99" or "bytes=-8" (the last ones), no longer than allowed. */
export function goodPart(range: string, most: number): boolean {
  const m = /^bytes=(\d{0,12})-(\d{1,12})$/.exec(range);
  if (!m) return false;
  const size = m[1] ? Number(m[2]) - Number(m[1]) + 1 : Number(m[2]);
  return size > 0 && size <= most;
}

/** What comes before each answer of /api/sources/ask. `state`: see server/sources/broker.ts. */
export interface Head { i: number; status: number; type: string; state: 'kept' | 'new' | 'old' | 'passed'; at?: number; part?: string; size: number }
export interface ServiceCalls { service: string; name: string; calls: number; avoided: number; bytes: number; failures: number }
export interface CallsAnswer { today: ServiceCalls[]; month: ServiceCalls[]; kept: { answers: number; bytes: number } }
