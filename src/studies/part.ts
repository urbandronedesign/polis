/**
 * « Études »: the proposals of a project, as they are kept and saved (design/formal-studies-plan.md): an optional part of the
 * project file (src/project/parts.ts). The drawing of the file stays that of « Volume », outside this list. Pure, no page.
 */

import type { Block } from '../volume/blocks';
import { readPlantList, type Plant, type Planted } from '../volume/plant';
import { NAME_MAX, readBlocks, type Variants } from '../volume/variants-part';

/** « atout », « réserve », or a few words without either. Never counted. */
export interface Mark { /** Of the criterion. */ c: number; is?: 'atout' | 'reserve'; say?: string }
/** Written by the students: what matters to them on this site. */
export interface Criterion { id: number; text: string }
/** The one they kept, and why. The study itself stays as it was judged. */
export interface Choice {
  id: number;
  why: string;
  /** What it does less well, and what to take from another. */
  less?: string;
  take?: string;
  day: string;
  /** Mark of the drawing that was chosen (`signOf`): it may be changed later. */
  sign: string;
}
export interface Proposal {
  /** Its number, as people say it: « 2 · Cour ». Never given twice in a project. */
  id: number;
  name: string;
  /** The idea behind it, and what was said of it. */
  idea?: string;
  critique?: string;
  marks?: Mark[];
  /** The number of the one it was copied from, even if that one is gone; 0 for « Volume ». */
  from?: number;
  blocks: Block[];
  /** Altitude of its lowest floor (m NGF). Buildings taken away, rules and soil belong to the site. */
  z: number;
  plants: Plant[];
}
export interface Studies {
  /** The next number. */
  next: number;
  /** The one that « Études » shows. */
  open?: number;
  list: Proposal[];
  /** « Corbeille ». */
  bin: Proposal[];
  criteria?: Criterion[];
  choice?: Choice;
  /** The number of the one « Volume » was copied from. */
  volumeOf?: number;
  /** Those this Polis cannot read, as they came: said (`proposalsUnread`, project/file.ts), and never lost with the next save. */
  unread?: unknown[];
  /** The same, from « Corbeille ». */
  unreadBin?: unknown[];
}

export const MAX_PROPOSALS = 12;
export const SAYS = { atout: 'Atout', reserve: 'Réserve' } as const;
export const TEXT_MAX = 600;
export const MAX_CRITERIA = 6;
export const CRITERION_MAX = 80;
export const SAY_MAX = 200;
/** All of them together: a whole project holds 2,000,000, with the drawing and the rest. */
export const MAX_STUDIES = 650_000;
export const studiesSlot = (parcelId: string): string => `polis.etudes.${parcelId}`;

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 1e6;
const words = (v: unknown): v is string | undefined => v === undefined || (typeof v === 'string' && v.length <= TEXT_MAX);

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max).trim() : '');
function readMarks(v: unknown): Mark[] {
  const seen = new Set<number>();
  return (Array.isArray(v) ? v : []).flatMap((m: unknown): Mark[] => {
    if (!obj(m) || !whole(m.c) || seen.has(m.c) || seen.size >= MAX_CRITERIA) return [];
    const say = text(m.say, SAY_MAX);
    const is = m.is === 'atout' || m.is === 'reserve' ? m.is : undefined;
    if (!is && !say) return [];
    seen.add(m.c);
    return [{ c: m.c, ...(is ? { is } : {}), ...(say ? { say } : {}) }];
  });
}
function readCriteria(v: unknown): Criterion[] {
  const out: Criterion[] = [];
  for (const c of Array.isArray(v) ? (v as unknown[]) : []) {
    const t = obj(c) ? text(c.text, CRITERION_MAX) : '';
    if (t && obj(c) && whole(c.id) && out.length < MAX_CRITERIA && !out.some((x) => x.id === c.id)) out.push({ id: c.id, text: t });
  }
  return out;
}
function readChoice(v: unknown, taken: number[]): Choice | null {
  if (!obj(v) || !whole(v.id) || !taken.includes(v.id)) return null;
  const [why, less, take] = [v.why, v.less, v.take].map((x) => text(x, TEXT_MAX));
  return { id: v.id, why, ...(less ? { less } : {}), ...(take ? { take } : {}), day: typeof v.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(v.day) ? v.day : '', sign: text(v.sign, 20) };
}

function readProposal(v: unknown): Proposal | null {
  if (!obj(v) || !whole(v.id) || typeof v.z !== 'number' || !(v.z >= -500 && v.z <= 9000) || !words(v.idea) || !words(v.critique)) return null;
  const [blocks, plants] = [readBlocks(v.blocks), readPlantList(v.plants)];
  if (!blocks || !plants) return null;
  const { idea, critique } = v;
  const marks = readMarks(v.marks);
  return {
    id: v.id, name: (typeof v.name === 'string' && v.name.slice(0, NAME_MAX).trim()) || `Proposition ${v.id}`,
    ...(idea ? { idea } : {}), ...(critique ? { critique } : {}), ...(marks.length ? { marks } : {}), ...(v.from === 0 || (whole(v.from) && v.from < v.id) ? { from: v.from } : {}),
    blocks, z: v.z, plants,
  };
}

/** Null when it is no list of proposals at all. One that cannot be read never takes the others with it. */
export function readStudies(v: unknown): Studies | null {
  if (!obj(v) || !Array.isArray(v.list) || (v.bin !== undefined && !Array.isArray(v.bin)) || [v.unread, v.unreadBin].some((x) => x !== undefined && !Array.isArray(x))) return null;
  const seen = new Set<number>();
  const [unread, unreadBin]: unknown[][] = [[], []];
  const take = (from: unknown[], max: number, not: unknown[]): Proposal[] => {
    const out: Proposal[] = [];
    for (const x of from) {
      const p = out.length < max ? readProposal(x) : null;
      if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); } else not.push(x);
    }
    return out;
  };
  const list = take(v.list, MAX_PROPOSALS, unread);
  const bin = take(v.bin ?? [], Infinity, unreadBin);
  // Tried again: this Polis may understand what the one before did not.
  list.push(...take((v.unread ?? []) as unknown[], MAX_PROPOSALS - list.length, unread));
  bin.push(...take((v.unreadBin ?? []) as unknown[], Infinity, unreadBin));
  // Nor is the number of one that cannot be read given to another.
  const taken = [...seen, ...[...unread, ...unreadBin].flatMap((x) => (obj(x) && whole(x.id) ? [x.id] : []))];
  const [criteria, choice] = [readCriteria(v.criteria), readChoice(v.choice, taken)];
  return {
    ...(criteria.length ? { criteria } : {}), ...(choice ? { choice } : {}), ...(whole(v.volumeOf) ? { volumeOf: v.volumeOf } : {}),
    next: Math.max(Number.isSafeInteger(v.next) ? (v.next as number) : 1, ...taken.map((n) => n + 1)),
    ...(list.some((p) => p.id === v.open) ? { open: v.open as number } : {}),
    list, bin, ...(unread.length ? { unread } : {}), ...(unreadBin.length ? { unreadBin } : {}),
  };
}

/** How many are kept in this browser, for the word under the step. */
export function countStudies(parcelId: string): number {
  try { return readStudies(JSON.parse(localStorage.getItem(studiesSlot(parcelId)) ?? 'null'))?.list.length ?? 0; } catch { return 0; }
}

export const studiesPart = {
  name: 'etudes', label: 'les propositions des études',
  /** 2: criteria, marks and choice. A Polis that only knows 1 keeps the part as it came, instead of dropping them. */
  version: 2, maxText: MAX_STUDIES, slot: studiesSlot,
  read: (data: unknown): Studies | null => readStudies(data),
};

/** The same value, whatever the order of its fields. */
export const plain = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (obj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/**
 * Variants A and B as proposals 1 and 2; the drawing itself is not touched. Null when there are none, or when what would be
 * written does not read back as exactly the same volumes and trees: the variants then stay as they are.
 */
export function fromVariants({ blocks, baseZ, variants: v, plants }: { blocks: Block[]; baseZ: number; variants?: Variants; plants?: Planted }): Studies | null {
  if (!v) return null;
  const shown = { blocks, z: baseZ };
  const other = { blocks: v.other, z: v.z ?? baseZ };
  const [a, b] = v.on ? [other, shown] : [shown, other];
  const list: Proposal[] = [
    { id: 1, name: v.names[0], ...a, plants: plants?.[0] ?? [] },
    { id: 2, name: v.names[1], from: 1, ...b, plants: plants?.[1] ?? [] }, // B always began as a copy of A
  ];
  const made: Studies = { next: 3, open: v.on + 1, list, bin: [] };
  const text = JSON.stringify(made);
  const back = text.length <= MAX_STUDIES ? readStudies(JSON.parse(text)) : null;
  return back && plain(back) === plain(JSON.parse(text)) ? back : null;
}
