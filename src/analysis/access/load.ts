/** Streets from IGN, places from the prepared extracts of INSEE and OpenStreetMap. Each part may fail alone; a failure is never an empty list. */

import { cached } from '../../data/cache';
import type { Frame } from '../../volume/frame';
import { pack, unpack, wfs, why } from '../form/load';
import type { Way } from './network';
import { readExtract, readOsm, type Extract, type OsmExtract, type Place } from './places';

const DAY = 86_400_000;
/** 15 minutes at 4 km/h in a straight line, and what is needed to walk round. */
export const HALF = 1100;

/** Where one does not walk: motorways and their ramps, ferries, tunnels, planned or fictive roads, ways closed to the public. */
export async function loadWays(frame: Frame): Promise<Way[]> {
  const kept = await cached(`acces.rues1:${frame.lon0.toFixed(5)},${frame.lat0.toFixed(5)},${HALF}`, 30 * DAY, async () => {
    const raw = await wfs('BDTOPO_V3:troncon_de_route', 'cleabs,nature,fictif,position_par_rapport_au_sol,etat_de_l_objet,acces_pieton,geometrie', 'cleabs', frame, HALF);
    const natures: string[] = [];
    const lines = raw.flatMap(({ geometry: g, properties: p }): number[][] => {
      const nature = String(p.nature ?? '');
      if (!g || p.fictif === true || p.etat_de_l_objet !== 'En service' || /autoroutier|Bretelle|Bac/.test(nature) || Number(p.position_par_rapport_au_sol) < 0 || /Restreint|Impossible|ayants droit/i.test(String(p.acces_pieton ?? ''))) return [];
      const parts = ((g.type as string) === 'LineString' ? [g.coordinates] : (g.type as string) === 'MultiLineString' ? g.coordinates : []) as number[][][];
      let n = natures.indexOf(nature);
      if (n < 0) n = natures.push(nature) - 1;
      return parts.filter((l) => l.length > 1).map((l) => [n, ...pack(l.map((c) => frame.toLocal(c)))]);
    });
    if (!lines.length) throw new Error('aucune rue reçue de l’IGN');
    return { natures, lines };
  });
  return kept.lines.map(([n, ...l]) => ({ nature: kept.natures[n], line: unpack(l) }));
}

const NANTES = /^44/;
/** Paris and the 24 towns of Nantes Métropole. Null elsewhere: said, not guessed. */
export async function loadExtract(codeInsee: string, towns: readonly string[]): Promise<Extract | null> {
  if (/^75/.test(codeInsee)) return (await import('./data/paris.json')).default as Extract;
  if (NANTES.test(codeInsee) && towns.includes(codeInsee)) return (await import('./data/nantes.json')).default as Extract;
  return null;
}
export const placesOf = (x: Extract, frame: Frame): Place[] => readExtract(x, (p) => frame.toLocal(p), HALF);

/** The same towns, and a kilometre around them. */
export async function loadOsm(codeInsee: string, towns: readonly string[], frame: Frame): Promise<{ day: string; places: Place[] } | null> {
  const x = /^75/.test(codeInsee) ? (await import('./data/osm-paris.json')).default
    : NANTES.test(codeInsee) && towns.includes(codeInsee) ? (await import('./data/osm-nantes.json')).default : null;
  return x && { day: x.day, places: readOsm(x as OsmExtract, (p) => frame.toLocal(p), HALF) };
}
export { why };
