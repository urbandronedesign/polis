/**
 * The project file (.polis): one parcel's own work, to save, hand in or move to
 * another computer. Never in it: keys, conversations, and the PLU rules Polis read.
 * A rule typed by a person is in it with its proof; it is checked and confirmed again where the file is opened.
 */

import { readBays } from '../volume/bays';
import { blankBrief, BRIEF_MAX, type Brief, type BriefUse } from '../brief/brief';
import type { Geometry, Position } from '../data/apicarto';
import { readTyped, type TypedRule } from '../plu/typed';
import { readCut, type SavedCut } from '../realistic/cut';
import { readParts, type Written } from './parts';
import { studiesPart, type Studies } from '../studies/part';
import { LIMITS, MAX_LEVELS, type Block } from '../volume/blocks';
import { readPitch } from '../volume/pitch';
import { readShape } from '../volume/shaped';
import { readScan, type SavedScan } from '../splat/saved';
import type { Pt } from '../volume/frame';
import type { Project } from '../volume/model';

export interface Drawing {
  /** The parcel's corners when it was drawn: tells when the cadastre has changed since. */
  corners: string;
  project: Project;
}

export interface ProjectFile {
  format: 'polis';
  version: 1;
  savedAt: string;
  /** `at`: a point inside the parcel, to find it again. */
  parcel: { id: string; at: [number, number] };
  drawing: Drawing | null;
  brief: Brief | null;
  streetWidthM: number | null;
  /** Rules typed by a person (plu/typed.ts), marked so. Absent when there are none. */
  typedRules?: TypedRule[];
  /** What is hidden in the Google view. Absent from older files. */
  cut?: SavedCut;
  /** Which scan is shown (its file's name, size and fingerprint) and how it is placed and cropped; never the scan itself. */
  scan?: SavedScan;
  /** Said when reading, never written: what of the scan could not be read. */
  scanLost?: 'all' | 'crops';
  /** Said when reading, never written: free shapes that could not be read; their volumes are simple again. */
  shapesLost?: number;
  /** Said when reading, never written: proposals kept as they came, because they could not be read. */
  proposalsUnread?: number;
  /** Optional parts (parts.ts): the section line, notes, a synthesis… Those this Polis does not understand stay in it as they came. */
  parts?: Written[];
  /** Said when reading, never written: the parts it cannot use, and whether some could not even be kept. */
  partsAside?: Written[];
  partsDropped?: true;
}

const MAX_BYTES = 2_000_000;
const USES: BriefUse[] = ['residential_sale', 'residential_rent', 'office', 'retail', 'mixed'];

export class BadFile extends Error {}
const need = (ok: unknown, what: string): void => { if (!ok) throw new BadFile(`Fichier Polis abîmé (${what}).`); };
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;

function ring(v: unknown): Pt[] {
  need(Array.isArray(v) && v.length >= 3 && v.length <= 1000 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((c) => num(c, -5000, 5000))), 'contour');
  return (v as Pt[]).map(([x, y]) => [x, y]);
}

/** `up`: how far the whole drawing was raised to be written (`packed`). */
function block(v: unknown, up: number): Block {
  if (!obj(v)) throw new BadFile('Fichier Polis abîmé (volume).');
  const { id, outline, holes, levels, floorH, group, roof, ground, fixed, air } = v;
  const from = up && typeof v.from === 'number' ? mm(v.from - up) : v.from;
  // A roof that cannot be read is dropped, and its volume stays.
  const pitch = readPitch(roof);
  need(num(id, 0, 1e9) && Number.isInteger(id) && num(from, -LIMITS.low, LIMITS.high) && num(levels, 1, MAX_LEVELS) && Number.isInteger(levels) && num(floorH, 2, 8) && Array.isArray(holes) && holes.length <= 100, 'volume');
  const b: Block = { id: id as number, outline: ring(outline), holes: (holes as unknown[]).map(ring), from: from as number, levels: levels as number, floorH: floorH as number, ...(ground === true ? { ground } : {}), ...(ground === true && fixed === true ? { fixed } : {}), ...(air === true && ground !== true ? { air } : {}), ...(num(group, 1, 1e9) && Number.isInteger(group) ? { group } : {}), ...(pitch ? { roof: pitch } : {}) };
  // So is a shape, but it is said (`shapesLost`): it was drawn by hand.
  const own = v.shape === undefined ? null : readShape(v.shape, b);
  const bays = readBays(v.bays);
  return { ...b, ...(own ? { shape: own } : {}), ...(bays ? { bays } : {}) };
}

const mm = (v: number) => Math.round(v * 1000) / 1000;
/**
 * As a project file holds it. A Polis from before platforms refuses a volume under ±0,00, and the whole file with it: the lowest one is
 * written at 0, and `zero` says how much higher ±0,00 really is. Such a Polis then shows each volume at its right altitude.
 */
export function packed(d: Drawing): Drawing {
  const up = mm(-Math.min(0, ...d.project.blocks.map((b) => b.from)));
  if (!up) return d;
  return { ...d, project: { ...d.project, baseZ: mm(d.project.baseZ - up), blocks: d.project.blocks.map((b) => ({ ...b, from: mm(b.from + up) })), zero: up } as Drawing['project'] };
}

/** Free shapes of `v` that `readDrawing` could not read: their volumes are simple again. */
export const shapesGone = (v: unknown, d: Drawing | null): number => {
  const drawn = obj(v) && obj(v.project) && Array.isArray(v.project.blocks) ? v.project.blocks : [];
  return drawn.filter((b, i) => obj(b) && b.shape !== undefined && !d?.project.blocks[i]?.shape).length;
};

export function readDrawing(v: unknown): Drawing {
  if (!obj(v) || !obj(v.project) || typeof v.corners !== 'string') throw new BadFile('Fichier Polis abîmé (dessin).');
  const { blocks, testRule, testSides, hidden, zero } = v.project;
  need(zero === undefined || num(zero, 0, LIMITS.low), 'niveau');
  const up = (zero as number | undefined) ?? 0;
  const baseZ = up && typeof v.project.baseZ === 'number' ? mm(v.project.baseZ + up) : v.project.baseZ;
  need(Array.isArray(blocks) && blocks.length <= 500 && num(baseZ, -500, 9000), 'dessin');
  const list = (blocks as unknown[]).map((b) => block(b, up));
  need(new Set(list.map((b) => b.id)).size === list.length, 'volumes en double');
  const sides = Array.isArray(testSides) ? testSides.filter((s): s is number => Number.isInteger(s) && num(s, 0, 1000)) : [];
  const gone = Array.isArray(hidden) ? hidden.filter((h): h is string => typeof h === 'string' && /^\w{1,40}$/.test(h)).slice(0, 3000) : [];
  return { corners: v.corners, project: { blocks: list, baseZ: baseZ as number, testRule: testRule === true, testSides: sides, ...(gone.length ? { hidden: gone } : {}) } };
}

function readBrief(v: unknown, parcelId: string): Brief {
  if (!obj(v)) throw new BadFile('Fichier Polis abîmé (brief).');
  const out = blankBrief(parcelId);
  for (const k of ['targetGfaM2', 'avgUnitShabM2', 'targetStoreys', 'targetHeightM', 'budgetEur', 'timelineMonths', 'landPriceEur'] as const) {
    need(v[k] === null || v[k] === undefined || num(v[k], -1e12, 1e12), 'brief');
    out[k] = (v[k] as number | null | undefined) ?? null;
  }
  if (USES.includes(v.use as BriefUse)) out.use = v.use as BriefUse;
  for (const k of ['sustainabilityGoals', 'goal'] as const) if (typeof v[k] === 'string') out[k] = v[k].slice(0, BRIEF_MAX.text);
  for (const k of ['seen', 'users'] as const) if (typeof v[k] === 'string') out[k] = v[k].slice(0, BRIEF_MAX.text);
  if (v.rooms !== undefined) {
    need(Array.isArray(v.rooms) && v.rooms.length <= BRIEF_MAX.rooms, 'brief');
    out.rooms = (v.rooms as unknown[]).map((r) => {
      if (!obj(r) || typeof r.name !== 'string' || typeof r.note !== 'string' || !(r.areaM2 === null || num(r.areaM2, 0, BRIEF_MAX.areaM2))) throw new BadFile('Fichier Polis abîmé (brief).');
      return { name: r.name.slice(0, BRIEF_MAX.name), areaM2: r.areaM2 as number | null, note: r.note.slice(0, BRIEF_MAX.note) };
    });
  }
  return out;
}

/** The file may come from anyone: only known fields are kept, each one checked. */
export function readProjectFile(text: string): ProjectFile {
  need(text.length <= MAX_BYTES, 'trop gros');
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new BadFile('Ce fichier n’est pas un projet Polis.');
  }
  if (!obj(v) || v.format !== 'polis') throw new BadFile('Ce fichier n’est pas un projet Polis.');
  if (v.version !== 1) throw new BadFile('Ce projet vient d’une version plus récente de Polis : mettez Polis à jour.');
  const p = v.parcel;
  if (!obj(p) || typeof p.id !== 'string' || !/^[\w -]{1,40}$/.test(p.id) || !Array.isArray(p.at) || !num(p.at[0], -180, 180) || !num(p.at[1], -90, 90)) throw new BadFile('Fichier Polis abîmé (parcelle).');
  // Only a display setting: a damaged one is left out, it must not keep the work from opening.
  const cut = readCut(v.cut);
  const scan = readScan(v.scan);
  const crops = (v.scan as { crops?: unknown } | null | undefined)?.crops;
  const scanLost = v.scan == null ? null : !scan ? 'all' as const : crops !== undefined && (!Array.isArray(crops) || crops.length !== scan.crops.length) ? 'crops' as const : null;
  const { parts, aside, dropped } = readParts(v.parts);
  let typed: TypedRule[] = [];
  try {
    if (v.typedRules != null) typed = readTyped(v.typedRules);
  } catch (e) {
    need(false, (e as Error).message);
  }
  const drawing = v.drawing == null ? null : readDrawing(v.drawing);
  const shapesLost = shapesGone(v.drawing, drawing);
  const studies = parts.find((x) => x.name === studiesPart.name)?.data as Studies | undefined;
  const proposalsUnread = (studies?.unread?.length ?? 0) + (studies?.unreadBin?.length ?? 0);
  return {
    format: 'polis', version: 1, savedAt: typeof v.savedAt === 'string' ? v.savedAt : '',
    parcel: { id: p.id, at: [p.at[0], p.at[1]] },
    drawing,
    brief: v.brief == null ? null : readBrief(v.brief, p.id),
    streetWidthM: num(v.streetWidthM, 0.1, 500) ? v.streetWidthM : null,
    ...(cut ? { cut } : {}),
    ...(scan ? { scan } : {}),
    ...(scanLost ? { scanLost } : {}),
    ...(shapesLost ? { shapesLost } : {}),
    ...(proposalsUnread ? { proposalsUnread } : {}),
    ...(typed.length ? { typedRules: typed } : {}),
    ...(parts.length || aside.length ? { parts: [...parts, ...aside] } : {}),
    ...(aside.length ? { partsAside: aside } : {}),
    ...(dropped ? { partsDropped: true as const } : {}),
  };
}

/** A point surely inside: the mean of the corners falls outside an L-shaped parcel, on the neighbour. */
export function pointInside(g: Geometry): [number, number] {
  const polys = (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]) as Position[][][];
  let best = { w: -1, at: [0, 0] as [number, number] };
  for (const rings of polys) {
    const ys = rings[0].map((p) => p[1]);
    const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
    for (let i = 1; i < 16; i++) {
      const y = lo + ((hi - lo) * i) / 16;
      const xs = rings.flatMap((r) => r.flatMap(([x1, y1], k) => {
        const [x2, y2] = r[(k + 1) % r.length];
        return y1 > y !== y2 > y ? [x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)] : [];
      })).sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > best.w) best = { w: xs[k + 1] - xs[k], at: [(xs[k] + xs[k + 1]) / 2, y] };
    }
  }
  return best.at;
}

export const fileName = (parcelId: string, day: string): string => `polis-${parcelId.replace(/\s+/g, '-')}-${day}.polis`;
