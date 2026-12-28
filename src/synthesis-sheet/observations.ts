/** What the student brought back from the site (src/fielddata), as things a sentence can be linked to. */

import { readField, sensitive, type Item } from '../fielddata/model';
import { fieldPart } from '../fielddata/part';

export interface Observation { id: string; label: string; text: string; day?: string; hour?: string; author?: string; lon?: number; lat?: number }

function said(i: Item): string {
  const people = i.count?.by.reduce((s, b) => s + b.n, 0);
  return [
    i.measure && `Mesuré sur place : ${i.measure.what} ${i.measure.value.toLocaleString('fr-FR')} ${i.measure.unit}`.trim(),
    i.count && `Compté sur place : ${people!.toLocaleString('fr-FR')} en ${i.count.minutes.toLocaleString('fr-FR')} min (${i.count.by.map((b) => `${b.name} ${b.n}`).join(', ')})`,
    i.text.trim(),
  ].filter(Boolean).join('. ');
}
/** Left out: what was thought before the visit (no observation), and what must not be shared. `held` counts the latter. */
export function toObservations(items: Item[]): { list: Observation[]; held: number } {
  const seen = items.filter((i) => !i.before && i.kind !== 'trace');
  const free = seen.filter((i) => !sensitive(i).length);
  return {
    held: seen.length - free.length,
    list: free.flatMap((i) => {
      const text = said(i) || i.title.trim();
      if (!text) return [];
      const [day, hour] = (i.time ?? '').split('T');
      return [{ id: i.id, label: i.title.trim() || 'Relevé', text, ...(day ? { day } : {}), ...(hour ? { hour: hour.slice(0, 5) } : {}), ...(i.author ? { author: i.author } : {}), ...(i.where ? { lon: i.where.at[0], lat: i.where.at[1] } : {}) }];
    }),
  };
}
export function fieldObservations(parcelId: string): { list: Observation[]; held: number } {
  const raw = localStorage.getItem(fieldPart.slot(parcelId));
  if (raw === null) return { list: [], held: 0 };
  const data = readField(JSON.parse(raw));
  if (!data) throw new Error('relevé illisible');
  return toObservations(data.items);
}
