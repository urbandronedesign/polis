/** The observations as facts for the synthesis, the documents and the assistant. Pure but for the reading of the store. */

import { KINDS, readField, sensitive, type FieldData, type Kind } from './model';
import { fieldPart } from './part';
import { details, headline } from './show';
import { dayOf, hourOf } from './time';
import type { LonLat } from './geo';

export interface FieldFact {
  id: string;
  /** What it is, for a list: « Comptage : 84 passages en 10 min ». */
  label: string;
  layer: string;
  question: string;
  text: string;
  category?: string;
  when?: string;
  day?: string;
  hour?: number;
  author?: string;
  at: LonLat | null;
  lon: number | null;
  lat: number | null;
  uncertaintyM: number | null;
  how: string | null;
  kind: Kind;
  sensitive: boolean;
  /** Thought before the visit. */
  prediction: boolean;
  /** Always: seen by a student at a moment. Never a measurement by a producer. */
  style: 'observation';
}

export function factsOf(d: FieldData, all = false): FieldFact[] {
  return d.items.filter((i) => i.kind !== 'trace' && (all || !sensitive(i).length)).map((i) => {
    const layer = d.layers.find((l) => i.tags[l.id] !== undefined);
    const tag = layer && i.tags[layer.id];
    const at = i.where?.at ?? null;
    const category = layer?.form === 'classes' ? layer.classes.find((c) => c.id === tag)?.name : tag === undefined ? undefined : String(tag);
    return {
      id: i.id, label: `${i.before ? 'Prévision' : KINDS[i.kind]} : ${headline(i)}`, layer: layer?.name ?? '', question: layer?.question ?? '',
      text: [i.text, ...(i.count || i.measure || i.before ? details({ ...i, time: undefined, author: undefined, marks: undefined }) : [])].filter(Boolean).join('\n'),
      ...(category && { category }), ...(i.time && { when: i.time, day: dayOf(i.time), hour: hourOf(i.time) }), ...(i.author && { author: i.author }),
      at, lon: at?.[0] ?? null, lat: at?.[1] ?? null, uncertaintyM: i.vague ?? i.where?.error ?? null, how: i.where?.how ?? null, kind: i.kind, sensitive: sensitive(i).length > 0, prediction: !!i.before, style: 'observation',
    };
  });
}

/** Of the parcel open in this browser. Items without consent, unchecked photos and those marked « à ne pas partager » are left out unless `all`. */
export function fieldFacts(parcelId: string, all = false): FieldFact[] {
  try {
    const d = readField(JSON.parse(localStorage.getItem(fieldPart.slot(parcelId)) ?? 'null'));
    return d ? factsOf(d, all) : [];
  } catch { return []; }
}
