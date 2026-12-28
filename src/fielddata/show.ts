/** What of the survey is shown, and how: filters, symbols, words, density. The same for the map, the maquette and the boards. Pure. */

import { cone, metres, type LonLat } from './geo';
import { INKS, KINDS, sensitive, type Class, type FieldData, type Item, type Kind, type Layer, type Symbol } from './model';
import { dayOf, hourOf, sayTime, seasonOf } from './time';
import { sayClock } from './words';

export interface Filter {
  /** The layer that gives colours and symbols; null: by kind of observation. */
  layer: string | null;
  /** Class ids of that layer; null: all. */
  classes: string[] | null;
  /** Hours of the day, [from, to[; the untimed are then left out and counted. */
  hours: [number, number] | null;
  author: string | null;
  kind: Kind | null;
  season: string | null;
}
export const ALL: Filter = { layer: null, classes: null, hours: null, author: null, kind: null, season: null };

export function passes(i: Item, f: Filter): boolean {
  if (f.kind && i.kind !== f.kind) return false;
  if (f.author && i.author !== f.author) return false;
  if (f.season && (!i.time || seasonOf(i.time) !== f.season)) return false;
  if (f.classes && f.layer && !f.classes.includes(String(i.tags[f.layer] ?? ''))) return false;
  if (f.hours) {
    if (!i.time) return false;
    const h = hourOf(i.time);
    // A count lasts: it is shown in every hour it touches.
    const end = h + (i.count ? i.count.minutes / 60 : 0);
    if (end < f.hours[0] || h >= f.hours[1]) return false;
  }
  return true;
}

const KIND_LOOK: Record<Kind, { color: string; symbol: Symbol }> = {
  photo: { color: INKS[0], symbol: 'rond' }, croquis: { color: INKS[1], symbol: 'carre' }, note: { color: INKS[2], symbol: 'triangle' }, entretien: { color: INKS[3], symbol: 'losange' },
  comptage: { color: INKS[6], symbol: 'etoile' }, mesure: { color: INKS[4], symbol: 'croix' }, tableau: { color: INKS[5], symbol: 'carre' }, trace: { color: INKS[7], symbol: 'rond' },
};
/** One hue from pale to dark: a scale is an order, not a set of kinds. */
const STEPS = ['#c9dcea', '#8fb8d6', '#5691bd', '#2a6b9c', '#123f63'];
export const stepColor = (v: number, l: Layer): string => STEPS[Math.round(((v - l.scale!.min) / (l.scale!.max - l.scale!.min)) * (STEPS.length - 1))];
export const UNTAGGED: Class = { id: '', name: 'Non classé', color: '#77705f', symbol: 'rond' };

export function lookOf(i: Item, layer: Layer | null): { color: string; symbol: Symbol } {
  if (!layer) return KIND_LOOK[i.kind];
  const t = i.tags[layer.id];
  if (layer.form === 'classes') return layer.classes.find((c) => c.id === t) ?? UNTAGGED;
  if (layer.form === 'echelle') return typeof t === 'number' ? { color: stepColor(t, layer), symbol: 'rond' } : UNTAGGED;
  return { color: t ? INKS[6] : UNTAGGED.color, symbol: 'rond' };
}
export interface Row { id: string; name: string; color: string; symbol: Symbol; n: number }
export function rowsOf(items: Item[], layer: Layer | null): Row[] {
  const count = (f: (i: Item) => boolean) => items.filter(f).length;
  if (!layer) return (Object.keys(KINDS) as Kind[]).flatMap((k) => { const n = count((i) => i.kind === k); return n ? [{ id: k, name: KINDS[k], ...KIND_LOOK[k], n }] : []; });
  const none = count((i) => i.tags[layer.id] === undefined);
  const rest = none ? [{ ...UNTAGGED, n: none }] : [];
  if (layer.form === 'classes') return [...layer.classes.map((c) => ({ ...c, n: count((i) => i.tags[layer.id] === c.id) })), ...rest];
  if (layer.form === 'echelle') {
    const { min, max, low, high } = layer.scale!;
    return [...Array.from({ length: max - min + 1 }, (_, k) => min + k).map((v) => ({ id: String(v), name: `${v}${v === min && low ? ` : ${low}` : v === max && high ? ` : ${high}` : ''}`, color: stepColor(v, layer), symbol: 'rond' as const, n: count((i) => i.tags[layer.id] === v) })), ...rest];
  }
  const by = new Map<string, number>();
  for (const i of items) { const t = i.tags[layer.id]; if (typeof t === 'string') by.set(t.toLowerCase(), (by.get(t.toLowerCase()) ?? 0) + 1); }
  return [...[...by].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t, n]) => ({ id: t, name: `« ${t} »`, color: INKS[6], symbol: 'rond' as const, n })), ...rest];
}

/** Drawn around (0, 0), about `r` from the centre. The dashed ring is the sign of an observation: official data never have it. */
export function symbolPath(s: Symbol, r: number): string {
  const p = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${+(x * r).toFixed(2)} ${+(y * r).toFixed(2)}`).join('L')}Z`;
  const star = Array.from({ length: 10 }, (_, k): [number, number] => { const a = (k * Math.PI) / 5; const q = k % 2 ? 0.5 : 1.12; return [Math.sin(a) * q, -Math.cos(a) * q]; });
  switch (s) {
    case 'carre': return p([[-0.82, -0.82], [0.82, -0.82], [0.82, 0.82], [-0.82, 0.82]]);
    case 'triangle': return p([[0, -1.05], [1, 0.75], [-1, 0.75]]);
    case 'losange': return p([[0, -1.1], [1.1, 0], [0, 1.1], [-1.1, 0]]);
    case 'croix': return p([[-0.35, -1], [0.35, -1], [0.35, -0.35], [1, -0.35], [1, 0.35], [0.35, 0.35], [0.35, 1], [-0.35, 1], [-0.35, 0.35], [-1, 0.35], [-1, -0.35], [-0.35, -0.35]]);
    case 'etoile': return p(star);
    default: return `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  }
}
/** A white disc, a dashed ring, the symbol. */
export const symbolSvg = ({ color, symbol }: { color: string; symbol: Symbol }, r: number, before = false): string =>
  `<circle r="${r}" fill="#fff" stroke="${color}" stroke-width="${r * 0.14}" stroke-dasharray="${r * 0.42} ${r * 0.24}"/><path d="${symbolPath(symbol, r * 0.52)}" fill="${before ? '#fff' : color}" stroke="${color}" stroke-width="${r * 0.14}"/>`;

/** The slice of ground a photo looks at: how far it sees is not known, so it stays short. */
export const VIEW_REACH = 28;
export const viewCone = (i: Item): LonLat[] | null => (i.where && i.dir !== undefined && !i.vague ? cone(i.where.at, i.dir, i.open ?? 60, VIEW_REACH) : null);

export const perHour = (i: Item): { name: string; n: number }[] => (i.count ? i.count.by.map((b) => ({ name: b.name, n: Math.round((b.n * 60) / i.count!.minutes) })) : []);
export const total = (i: Item): number => i.count?.by.reduce((s, b) => s + b.n, 0) ?? 0;
const fr = (v: number, d = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
export const sayMinutes = (m: number): string => (m < 1 ? `${Math.round(m * 60)} s` : `${fr(m)} min`);

/** One line for a list or a card. */
export function headline(i: Item): string {
  if (i.count) return i.title || `${total(i)} passages en ${sayMinutes(i.count.minutes)}`;
  if (i.measure) return `${i.title || i.measure.what} : ${fr(i.measure.value, 2)} ${i.measure.unit}`.trim();
  return i.title || i.text.split('\n')[0].slice(0, 80) || (i.kind === 'photo' ? 'Photo' : KINDS[i.kind]);
}
export function details(i: Item): string[] {
  const out: string[] = [];
  if (i.before) out.push('Prévision faite avant la visite : pas une observation.');
  if (i.count) {
    out.push(i.count.by.map((b) => `${b.name} : ${b.n}`).join(' · '));
    out.push(`Compté pendant ${sayMinutes(i.count.minutes)}${i.time ? `, à partir de ${i.time.slice(11, 16).replace(':', ' h ')}` : ''}${i.count.across ? ', au passage d’une ligne' : ', à un point'}. Vaut pour ce moment seulement, pas pour la journée.`);
  }
  if (i.measure) out.push('Mesure d’étudiant, indicative : appareil non étalonné.');
  if (i.marks?.length) out.push(...i.marks.slice(0, 6).map((m) => `${sayClock(m.t)} ${m.text}`));
  if (i.time) out.push(sayTime(i.time) + (i.timeBy === 'nom' ? ' (lu dans le nom du fichier)' : ''));
  if (i.author) out.push(`Relevé par ${i.author}`);
  return out;
}

/** « 24 observations, du 12/03/2026 au 14/03/2026 » */
export function sayMany(items: Item[]): string {
  const seen = items.filter((i) => !i.before);
  const days = seen.flatMap((i) => (i.time ? [dayOf(i.time)] : [])).sort();
  const day = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const dates = !days.length ? 'sans date' : days[0] === days[days.length - 1] ? `le ${day(days[0])}` : `du ${day(days[0])} au ${day(days[days.length - 1])}`;
  const undated = seen.filter((i) => !i.time).length;
  const guesses = items.length - seen.length;
  return `${seen.length} observation${seen.length > 1 ? 's' : ''}, ${dates}${days.length && undated ? ` (${undated} sans date)` : ''}${guesses ? ` · ${guesses} prévision${guesses > 1 ? 's' : ''} d’avant la visite` : ''}`;
}

/** Under this, a coloured surface would only draw the student's own walk. */
export const ENOUGH = 30;
export const NEAR = 25;
export interface Cell { at: LonLat; n: number }
/** Number of observations within 25 m of the middle of each 10 m square. A count of notes, never of the thing noted. */
export function density(items: Item[], step = 10): Cell[] | null {
  const p = items.filter((i) => i.where && !i.before && !i.vague && i.kind !== 'trace' && (i.where.error ?? 0) <= NEAR).map((i) => i.where!.at);
  if (p.length < ENOUGH) return null;
  const [kx, ky] = [111320 * Math.cos((p[0][1] * Math.PI) / 180), 111200];
  const xy = p.map(([x, y]) => [x * kx, y * ky]);
  const cells = new Map<string, Cell>();
  const r = Math.ceil(NEAR / step);
  for (const [x, y] of xy) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const [cx, cy] = [Math.floor(x / step) + i, Math.floor(y / step) + j];
    const [mx, my] = [(cx + 0.5) * step, (cy + 0.5) * step];
    if (Math.hypot(mx - x, my - y) > NEAR) continue;
    const k = `${cx} ${cy}`;
    const c = cells.get(k);
    if (c) c.n++; else cells.set(k, { at: [mx / kx, my / ky], n: 1 });
  }
  return [...cells.values()].filter((c) => c.n > 1);
}

/** Counts made at one place, to be compared by hour: within 15 m of each other. */
export function sameSpot(i: Item, all: Item[]): Item[] {
  return i.where ? all.filter((x) => x.count && x.where && metres(x.where.at, i.where!.at) <= 15).sort((a, b) => (a.time ? hourOf(a.time) : 0) - (b.time ? hourOf(b.time) : 0)) : [];
}

export const shareable = (d: FieldData): Item[] => d.items.filter((i) => !sensitive(i).length);
