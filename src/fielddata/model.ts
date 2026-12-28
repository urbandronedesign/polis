/**
 * What students bring back from the site: photos, sketches, notes, interviews, counts, measures, routes. Always an
 * observation made by people, at a moment: never a measurement by a producer, never a rule. Pure: the server reads it too.
 */

import { isObj, line, readAsset, type Asset } from '../library/asset';
import { goodPlace, round7, type LonLat } from './geo';
import { goodTime } from './time';

export const KINDS = { photo: 'Photo', croquis: 'Croquis', note: 'Note', entretien: 'Entretien', comptage: 'Comptage', mesure: 'Mesure', tableau: 'Ligne de tableau', trace: 'Parcours' } as const;
export type Kind = keyof typeof KINDS;

/** How the place was found. The order is the order of trust. */
export const HOW = {
  gps: 'position écrite par l’appareil', feuille: 'feuille de relevé reconnue', fichier: 'coordonnées du fichier', trace: 'heure comparée au tracé de la marche',
  points: 'repères communs', adresse: 'adresse trouvée par l’IGN, confirmée', voisines: 'estimé d’après les photos voisines', main: 'placé à la main', ici: 'position de cet appareil',
} as const;
export type How = keyof typeof HOW;
export interface Where {
  at: LonLat;
  how: How;
  /** Metres; null: not known, and said so. */
  error: number | null;
}

export interface Item {
  id: string;
  kind: Kind;
  title: string;
  text: string;
  /** Null: waiting for a place. */
  where: Where | null;
  /** What was found by itself, before a hand moved it. */
  first?: Where;
  /** Compass direction of the view, and how it was known. */
  dir?: number;
  dirBy?: 'appareil' | 'main';
  /** Opening of the view, degrees. */
  open?: number;
  /** Clock on site. */
  time?: string;
  timeBy?: 'appareil' | 'nom' | 'main';
  author?: string;
  /** Layer → class (id), figure or words. */
  tags: Record<string, string | number>;
  /** The picture, reduced and without its hidden data; or the voice. */
  file?: Asset;
  /** The pen strokes of a sheet, paper removed, and the ground its picture covers: top left, then clockwise. */
  ink?: Asset;
  corners?: LonLat[];
  sheet?: { number: number; scale: number; topic?: number };
  /** Thought before the visit: never counted with what was seen. */
  before?: true;
  route?: LonLat[];
  /** Interview: asked before anything else. */
  consent?: { given: boolean; what: string };
  /** Seconds from the start of the recording. */
  marks?: { t: number; text: string }[];
  count?: { minutes: number; across?: [LonLat, LonLat]; by: { name: string; n: number }[] };
  measure?: { what: string; value: number; unit: string };
  /** Metres by which the place was made vague. The true one is not kept. */
  vague?: 50 | 100;
  /** Faces and plates in a picture. Absent: nobody has looked. */
  faces?: 'aucun' | 'floutes';
  /** The person marked it as not to be shared. */
  hidden?: true;
}

export const SYMBOLS = ['rond', 'carre', 'triangle', 'losange', 'croix', 'etoile'] as const;
export type Symbol = (typeof SYMBOLS)[number];
export interface Class { id: string; name: string; color: string; symbol: Symbol }
export interface Layer {
  id: string;
  name: string;
  question: string;
  form: 'classes' | 'echelle' | 'mots';
  classes: Class[];
  /** For a scale: from `low` (min) to `high` (max), in whole steps. */
  scale?: { min: number; max: number; low: string; high: string };
}
export interface FieldData { layers: Layer[]; items: Item[] }

export const MAX = { items: 1000, layers: 12, classes: 8, text: 20_000, files: 120, all: 400_000, marks: 300, route: 3000 } as const;
/** Eight inks that colour-blind people tell apart (Okabe and Ito, darkened to be seen on a pale map); each also has its symbol. */
export const INKS = ['#0b6ea8', '#c25a00', '#00795a', '#a8457f', '#8a6d00', '#3b7fa6', '#5b4a9c', '#3d3a33'] as const;

export const blank = (): FieldData => ({ layers: [], items: [] });
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 10);

const id = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v);
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
/** Several lines, without the characters that disguise a text. */
export const words = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, most).replace(/\p{Cs}/gu, '').trimEnd() : '');
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined);
const list = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);

function readWhere(v: unknown): Where | null {
  if (!isObj(v) || !goodPlace(v.at) || !(typeof v.how === 'string' && Object.hasOwn(HOW, v.how))) return null;
  return { at: round7(v.at), how: v.how as How, error: num(v.error, 0, 1e6) ? +v.error.toFixed(1) : null };
}
const places = (v: unknown, most: number): LonLat[] => list(v, most).filter(goodPlace).map(round7);

export function readItem(v: unknown, layers: Layer[]): Item | null {
  if (!isObj(v) || !id(v.id) || !(typeof v.kind === 'string' && Object.hasOwn(KINDS, v.kind))) return null;
  const out: Item = { id: v.id, kind: v.kind as Kind, title: line(v.title, 120), text: words(v.text, MAX.text), where: readWhere(v.where), tags: {} };
  const first = readWhere(v.first);
  const vague = v.vague === 50 || v.vague === 100 ? v.vague : undefined;
  // A place made vague on purpose does not travel with the true one beside it.
  if (first && !vague) out.first = first;
  if (num(v.dir, 0, 360) && !vague) { out.dir = +(v.dir % 360).toFixed(1); out.dirBy = oneOf(v.dirBy, ['appareil', 'main'] as const) ?? 'main'; }
  if (num(v.open, 5, 180)) out.open = +v.open.toFixed(1);
  if (goodTime(v.time)) { out.time = v.time.length === 16 ? `${v.time}:00` : v.time; out.timeBy = oneOf(v.timeBy, ['appareil', 'nom', 'main'] as const) ?? 'main'; }
  const author = line(v.author, 40);
  if (author) out.author = author;
  for (const l of layers) {
    const t = isObj(v.tags) && Object.hasOwn(v.tags, l.id) ? v.tags[l.id] : undefined;
    if (l.form === 'classes' ? l.classes.some((c) => c.id === t) : l.form === 'echelle' ? num(t, l.scale!.min, l.scale!.max) : typeof t === 'string' && line(t, 80)) out.tags[l.id] = l.form === 'mots' ? line(t, 80) : (t as string | number);
  }
  // Nor with the strokes laid on the map, a line or a way, which give it as well.
  for (const k of ['file', 'ink'] as const) { const a = readAsset(v[k]); if (a && !(vague && k === 'ink')) out[k] = a; }
  const corners = vague ? [] : places(v.corners, 4);
  if (corners.length === 4) out.corners = corners;
  if (isObj(v.sheet) && num(v.sheet.number, 1, 255) && num(v.sheet.scale, 50, 65535)) out.sheet = { number: v.sheet.number, scale: v.sheet.scale, ...(num(v.sheet.topic, 0, 15) && { topic: v.sheet.topic }) };
  if (v.before === true) out.before = true;
  const route = vague ? [] : places(v.route, MAX.route);
  if (route.length > 1) out.route = route;
  if (isObj(v.consent)) out.consent = { given: v.consent.given === true, what: line(v.consent.what, 300) };
  const marks = list(v.marks, MAX.marks).flatMap((m) => (isObj(m) && num(m.t, 0, 1e5) ? [{ t: +m.t.toFixed(1), text: words(m.text, 1000) }] : []));
  if (marks.length) out.marks = marks;
  if (isObj(v.count) && num(v.count.minutes, 0.01, 1440)) {
    const across = vague ? [] : places(v.count.across, 2);
    out.count = { minutes: +v.count.minutes.toFixed(2), by: list(v.count.by, 12).flatMap((b) => (isObj(b) && line(b.name, 40) && num(b.n, 0, 1e6) ? [{ name: line(b.name, 40), n: Math.round(b.n) }] : [])), ...(across.length === 2 && { across: across as [LonLat, LonLat] }) };
  }
  if (isObj(v.measure) && line(v.measure.what, 60) && num(v.measure.value, -1e9, 1e9)) out.measure = { what: line(v.measure.what, 60), value: v.measure.value, unit: line(v.measure.unit, 12) };
  if (vague) out.vague = vague;
  const faces = oneOf(v.faces, ['aucun', 'floutes'] as const);
  if (faces) out.faces = faces;
  if (v.hidden === true) out.hidden = true;
  return out;
}

export function readLayer(v: unknown): Layer | null {
  if (!isObj(v) || !id(v.id)) return null;
  const form = oneOf(v.form, ['classes', 'echelle', 'mots'] as const);
  const name = line(v.name, 60);
  if (!form || !name) return null;
  const seen = new Set<string>();
  const classes = form !== 'classes' ? [] : list(v.classes, MAX.classes).flatMap((c): Class[] => {
    if (!isObj(c) || !id(c.id) || seen.has(c.id) || !line(c.name, 40)) return [];
    seen.add(c.id);
    return [{ id: c.id, name: line(c.name, 40), color: typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color.toLowerCase() : INKS[0], symbol: oneOf(c.symbol, SYMBOLS) ?? 'rond' }];
  });
  const s = v.scale;
  const scale = form !== 'echelle' ? undefined : isObj(s) && Number.isInteger(s.min) && Number.isInteger(s.max) && num(s.min, -10, 10) && num(s.max, -10, 10) && s.min < s.max
    ? { min: s.min, max: s.max, low: line(s.low, 40), high: line(s.high, 40) } : { min: 1, max: 5, low: '', high: '' };
  return { id: v.id, name, question: line(v.question, 200), form, classes, ...(scale && { scale }) };
}

/** From any file: known fields only, each checked. Null when it is not a survey at all. */
export function readField(v: unknown): FieldData | null {
  if (!isObj(v) || !Array.isArray(v.items) || !Array.isArray(v.layers)) return null;
  const once = <T extends { id: string }>(all: T[]) => all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i);
  const layers = once(list(v.layers, MAX.layers).flatMap((l) => readLayer(l) ?? []));
  return { layers, items: once(list(v.items, MAX.items).flatMap((i) => readItem(i, layers) ?? [])) };
}

export const filesOf = (d: FieldData): Asset[] => {
  const all = d.items.flatMap((i) => [i.file, i.ink].filter((a): a is Asset => !!a));
  return all.filter((a, i) => all.findIndex((b) => b.sha256 === a.sha256) === i);
};

export const isVoice = (i: Item): boolean => i.kind === 'entretien' && !!i.file;
/** Why it must not leave without thinking; empty when nothing holds it back. */
export function sensitive(i: Item): string[] {
  return [
    i.hidden && 'marqué « à ne pas partager »',
    i.kind === 'entretien' && !i.consent?.given && 'entretien sans accord noté',
    i.kind === 'entretien' && i.consent?.given && !i.consent.what && 'accord noté sans dire sur quoi',
    isVoice(i) && 'voix enregistrée',
    i.kind === 'photo' && i.file && !i.faces && 'visages et plaques non vérifiés',
  ].filter((x): x is string => !!x);
}

export function sayWhere(i: Item): string {
  if (!i.where) return 'Sans position';
  if (i.vague) return `Position rendue floue à ${i.vague} m près`;
  const { how, error } = i.where;
  const by = HOW[how].charAt(0).toUpperCase() + HOW[how].slice(1);
  return `${by}, ${error === null ? (how === 'gps' ? 'précision non donnée par l’appareil (souvent 5 à 30 m en ville)' : 'précision non connue') : `à ${error < 1 ? 'moins de 1' : `environ ${Math.round(error)}`} m près`}`;
}
