/**
 * Sun hours of every proposal, worked out for one day and kept with the project beside that day. A result belongs to a drawing on a
 * site: when either has changed, it is still shown, and said to be old. An optional part of the project (src/project/parts.ts).
 */

import type { Block } from '../volume/blocks';
import type { SunReading } from '../volume/handle';
import type { Plant } from '../volume/plant';
import { plain } from './part';
import type { Drawn } from './shelf';

export interface Kept {
  id: number;
  /** Of the drawing, and of the site it was worked out on. */
  sign: string;
  site: string;
  /** Mean hours on the free ground of the parcel, and within 20 m round it; null where there is no ground. */
  parcel: number | null;
  around: number | null;
  /** What was counted for this one, and what did not come. */
  limits: string;
  gaps: string;
}
export interface SunDay { day: string; list: Kept[] }
export interface Suns { days: SunDay[] }

/** An equinox, two solstices, and one of their own. */
export const MAX_DAYS = 4;
const MAX_LIST = 12;
const hours = (v: unknown): v is number | null => v === null || (typeof v === 'number' && v >= 0 && v <= 24);
const short = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
export function readSuns(v: unknown): Suns | null {
  const days = (v as { days?: unknown } | null)?.days;
  if (!Array.isArray(days)) return null;
  return { days: days.slice(0, MAX_DAYS).flatMap((d: Partial<SunDay> | null) => {
    if (!d || !short(d.day, 10) || !/^\d{4}-\d\d-\d\d$/.test(d.day) || !Array.isArray(d.list)) return [];
    const list = d.list.slice(0, MAX_LIST).flatMap((x: Partial<Kept> | null) => (x && Number.isInteger(x.id) && x.id! >= 1 && short(x.sign, 20) && short(x.site, 20) && hours(x.parcel) && hours(x.around) && short(x.limits, 400) && short(x.gaps, 60)
      ? [{ id: x.id!, sign: x.sign, site: x.site, parcel: x.parcel, around: x.around, limits: x.limits, gaps: x.gaps }] : []));
    return list.length ? [{ day: d.day, list }] : [];
  }) };
}
export const sunsPart = { name: 'etudes-soleil', label: 'le soleil des propositions', version: 1, maxText: 30_000, slot: (id: string): string => `polis.etudes-soleil.${id}`, read: readSuns };

/** A short mark of a text: two that differ have different marks, for all we need. */
export function markOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}
const signs = new WeakMap<Block[], { z: number; plants: Plant[]; sign: string }>();
/** Of the drawing itself: a copy that has not changed has the same one, whatever it is called. */
export function signOf({ blocks, z, plants }: Drawn): string {
  const had = signs.get(blocks);
  if (had && had.z === z && had.plants === plants) return had.sign;
  const sign = markOf(plain([blocks, z, plants]));
  signs.set(blocks, { z, plants, sign });
  return sign;
}

export interface SunsHost {
  read(): Suns | null;
  /** False: the browser is full. */
  keep(s: Suns): boolean;
  proposals(): { id: number; drawn: Drawn }[];
  /** What the sun depends on besides the drawing. Null: it is still loading, and nothing can be said to be old. */
  site(): string | null;
  /** One after the other; `each` as soon as one is there. */
  run(day: string, list: Drawn[], each: (i: number, r: SunReading) => void, signal: AbortSignal): Promise<void>;
  changed(): void;
}
export interface Told { parcel: number | null; around: number | null; limits: string; gaps: string; old: boolean }

export function createSuns(o: SunsHost) {
  let kept: Suns = o.read() ?? { days: [] };
  let going: { day: string; done: number; of: number; stop: AbortController } | null = null;
  let said = '';
  const dayOf = (day: string) => kept.days.find((d) => d.day === day);
  /** The one of this drawing if there is one, whichever proposal it was worked out for; else the last one of this proposal. */
  function of(id: number | null, drawn: Drawn, day: string): Told | null {
    const d = dayOf(day);
    if (!d) return null;
    const [sign, site] = [signOf(drawn), o.site()];
    const good = (k: Kept) => k.sign === sign && (site === null || k.site === site);
    const k = d.list.find(good) ?? d.list.find((x) => x.id === id);
    return k ? { parcel: k.parcel, around: k.around, limits: k.limits, gaps: k.gaps, old: !good(k) } : null;
  }
  const missing = (day: string) => o.proposals().filter((p) => { const t = of(p.id, p.drawn, day); return !t || t.old || !!t.gaps; });
  function put(day: string, k: Kept): void {
    const was = dayOf(day);
    const found = [k, ...(was?.list ?? [])];
    // A copy may have lived on the result of its original: it takes its own before that one goes.
    const list = o.proposals().flatMap((p) => {
      const sign = signOf(p.drawn);
      const x = found.find((f) => f.sign === sign && f.site === k.site) ?? found.find((f) => f.sign === sign) ?? found.find((f) => f.id === p.id);
      return x ? [{ ...x, id: p.id }] : [];
    });
    kept = { days: [{ day, list }, ...kept.days.filter((d) => d !== was)].slice(0, MAX_DAYS) };
    if (!o.keep(kept)) said = 'Résultats non enregistrés : mémoire du navigateur pleine.';
  }
  async function start(day: string): Promise<void> {
    if (going) return;
    const site = o.site();
    const list = missing(day);
    if (site === null || !list.length) return;
    const stop = new AbortController();
    const mine = going = { day, done: 0, of: list.length, stop };
    said = '';
    o.changed();
    try {
      const work = list.map((p) => ({ ...p, sign: signOf(p.drawn) }));
      await o.run(day, work.map((p) => p.drawn), (i, r) => {
        if (stop.signal.aborted) return;
        // Another site from here on: two proposals of one table would not have been judged on the same one.
        if (o.site() !== site) { said = 'Le site a changé pendant le calcul : relancez-le.'; stop.abort(); return; }
        put(day, { limits: (r.limits ?? '').slice(0, 400), gaps: (r.gaps ?? '').slice(0, 60), id: work[i].id, sign: work[i].sign, site, parcel: r.parcel?.mean ?? null, around: r.around && !Number.isNaN(r.around.with) ? r.around.with : null });
        mine.done = i + 1;
        o.changed();
      }, stop.signal);
    } catch (e) {
      if (!stop.signal.aborted) said = `Calcul non abouti (${(e as Error).message}).`;
    }
    if (going === mine) going = null;
    o.changed();
  }
  return {
    of, start, missing,
    going: () => going && { day: going.day, done: going.done, of: going.of },
    said: () => said,
    /** What is already worked out stays. */
    stop(): void { going?.stop.abort(); going = null; o.changed(); }, // at once, even while something slow is on its way
  };
}
