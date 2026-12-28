/** The survey as a file for others: what it holds is said before it is made. Pure. */

import type { FieldData, Item } from './model';
import { KINDS, sensitive } from './model';
import { details, headline } from './show';

export interface Contents { items: number; photos: number; voices: number; interviews: number; vague: number; held: { why: string; n: number }[]; first: string[] }
export function contentsOf(d: FieldData): Contents {
  const held = new Map<string, number>();
  for (const i of d.items) for (const w of sensitive(i)) held.set(w, (held.get(w) ?? 0) + 1);
  return {
    items: d.items.length, photos: d.items.filter((i) => i.kind === 'photo' && i.file).length, voices: d.items.filter((i) => i.kind === 'entretien' && i.file).length, interviews: d.items.filter((i) => i.kind === 'entretien').length,
    vague: d.items.filter((i) => i.vague).length, held: [...held].map(([why, n]) => ({ why, n })), first: [...new Set(d.items.flatMap((i) => i.author ?? []))],
  };
}
export const withoutSensitive = (d: FieldData): FieldData => ({ ...d, items: d.items.filter((i) => !sensitive(i).length).map(({ author: _, ...i }) => i) });

/** GeoJSON, WGS84. Pictures and voices are never in it: only that there is one. */
export function toGeoJson(d: FieldData, parcelId: string): string {
  const shape = (i: Item) => (i.route && !i.vague ? { type: 'LineString', coordinates: i.route } : i.count?.across && !i.vague ? { type: 'LineString', coordinates: i.count.across } : i.where ? { type: 'Point', coordinates: i.where.at } : null);
  return JSON.stringify({
    type: 'FeatureCollection', name: `polis-releve-${parcelId}`,
    description: `Observations d’étudiants, parcelle ${parcelId}. Pas des mesures ni des données officielles.`,
    features: d.items.map((i) => ({
      type: 'Feature', id: i.id, geometry: shape(i),
      properties: {
        type: i.before ? 'prévision' : 'observation', genre: KINDS[i.kind], titre: headline(i), texte: i.text, date: i.time ?? null, position: i.where?.how ?? null, precision_m: i.vague ?? i.where?.error ?? null, position_floue: !!i.vague,
        ...(i.dir !== undefined && { direction: i.dir }), ...(i.author && { auteur: i.author }), ...(i.file && { fichier: i.kind === 'entretien' ? 'voix, non jointe' : 'image, non jointe' }),
        ...(i.count && { duree_min: i.count.minutes, comptage: Object.fromEntries(i.count.by.map((b) => [b.name, b.n])) }), ...(i.measure && { mesure: i.measure.what, valeur: i.measure.value, unite: i.measure.unit }),
        ...(i.count || i.measure ? { avertissement: details(i).find((x) => /journée|indicative/.test(x)) } : {}),
        ...Object.fromEntries(d.layers.flatMap((l) => { const t = i.tags[l.id]; return t === undefined ? [] : [[l.name, l.form === 'classes' ? l.classes.find((c) => c.id === t)?.name ?? '' : t]]; })),
      },
    })),
  }, null, 1);
}
