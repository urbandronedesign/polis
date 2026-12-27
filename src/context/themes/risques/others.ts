/** Other sources of the risk maps: the City of Paris, the Géoportail de l'Urbanisme, IGN commune outlines. */

import type { Frame } from '../../../volume/frame';
import { wfs } from '../../data';
import { areaIn, type Box, type Poly } from '../../geo';
import { ask, readFeatures, shapesOf, type Raw } from './brgm';

const PARIS = 'https://opendata.paris.fr/api/explore/v2.1/catalog/datasets';
const WHO = 'Paris Data';

async function json<T>(url: string, who: string): Promise<T> {
  const text = await ask(url, who);
  try { return JSON.parse(text) as T; } catch { throw new Error(`réponse inattendue de ${who}`); }
}

export interface CityZone { polys: Poly[]; v: Record<string, unknown> }

/** Objects of a City dataset in the box. The City empties datasets it retires: an empty one is an error, not "nothing". */
export async function city(id: string, frame: Frame, b: Box): Promise<CityZone[]> {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  const where = encodeURIComponent(`intersects(geo_shape, geom'POLYGON((${[[w, s], [e, s], [e, n], [w, n], [w, s]].map((p) => p.join(' ')).join(', ')}))')`);
  const [about, count, text] = await Promise.all([
    json<{ metas?: { default?: { records_count?: number } } }>(`${PARIS}/${id}`, WHO),
    json<{ total_count?: number }>(`${PARIS}/${id}/records?limit=0&where=${where}`, WHO),
    ask(`${PARIS}/${id}/exports/geojson?where=${where}`, WHO),
  ]);
  const got = readFeatures(text, WHO);
  if (!(Number(about.metas?.default?.records_count) > 0)) throw new Error('le jeu de données de la Ville de Paris est vide');
  if (typeof count.total_count !== 'number' || count.total_count !== got.length) throw new Error('réponse incomplète de Paris Data');
  return got.map((f) => ({ polys: shapesOf(f, frame), v: f.properties }));
}

export interface Commune { code: string; polys: Poly[] }
/** Communes meeting the box. Every place in France has one: none means a wrong answer. */
export async function communes(frame: Frame, b: Box): Promise<Commune[]> {
  const all = (await wfs('commune', 'code_insee', frame, b)).map((f) => ({ code: String(f.properties.code_insee ?? ''), polys: shapesOf(f as Raw, frame) }));
  if (!all.length || all.some((c) => !c.code)) throw new Error('communes non trouvées auprès de l’IGN');
  return all;
}
export const parisOf = (all: Commune[]): Poly[] => all.filter((c) => c.code.startsWith('75')).flatMap((c) => c.polys);
/** The sheet shows ground outside Paris. */
export const beyond = (paris: Poly[], b: Box): boolean => paris.reduce((s, p) => s + areaIn(p, b), 0) < (b.x1 - b.x0) * (b.y1 - b.y0) - 1;

export interface Envelope { name: string; /** ISO day of the act, from its file name. */ date: string | null; file: string; topic: 'eau' | 'sol' | 'autre' | 'inconnu'; polys: Poly[] }

/** The Géoportail does not say which risk a plan is about: read from its name, and "inconnu" rather than dropped. */
export function topicOf(name: string): Envelope['topic'] {
  if (/inond|ppr[-_ ]?n?[-_ ]?i(?![a-z])|ppri(?!f)|submer|crue|ruissel|rhone|\bpss\b|_pss_|(?<![a-z])ino(?![a-z])/i.test(name)) return 'eau';
  if (/argil|s[eéè]che|carri|mouvement|ppr[-_ ]?mt|affaiss|effondr|gypse|cavit|[eé]boul|glissement/i.test(name)) return 'sol';
  if (/pprif|incendie|for[eê]t|avalanche|pprt|technolog|s[eé]?ism|volcan/i.test(name)) return 'autre';
  return 'inconnu';
}
export function envelopeOf(f: Raw, frame: Frame): Envelope {
  const p = f.properties;
  const file = String(p.fichier ?? '');
  const day = /_(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])_/.exec(file);
  const raw = String(p.nomass ?? '');
  return {
    name: String(p.nomsuplitt ?? '').trim() || raw.replace(/^PM1_|_ass$/g, '').replace(/_/g, ' ') || 'plan sans nom',
    date: day ? `${day[1]}-${day[2]}-${day[3]}` : null, file, topic: topicOf(`${String(p.nomsuplitt ?? '')} ${raw}`), polys: shapesOf(f, frame),
  };
}

/** Outer limits of the risk plans in force as public servitudes (PM1). They rarely tell the zones apart. */
export async function envelopes(frame: Frame, b: Box): Promise<Envelope[]> {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  const text = await ask(`https://data.geopf.fr/wfs/ows?${new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'wfs_sup:assiette_sup_s', OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', COUNT: '1000',
    CQL_FILTER: `suptype='pm1' AND BBOX(the_geom,${[w, s, e, n].join(',')},'EPSG:4326')`,
  })}`, 'le Géoportail de l’Urbanisme');
  const got = readFeatures(text, 'le Géoportail de l’Urbanisme');
  if ((JSON.parse(text) as { numberMatched?: number }).numberMatched !== got.length) throw new Error('réponse incomplète du Géoportail de l’Urbanisme');
  return got.map((f) => envelopeOf(f, frame));
}
