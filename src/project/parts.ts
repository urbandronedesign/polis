/**
 * The optional parts of a project: the section line, notes taken on site, the student's synthesis… Each belongs to the
 * code that shows it. This list is all that the project file, the working copy and the library need to know of them.
 *
 * To add one: write its `Part` in your own folder, without anything that needs a page (the server reads projects too),
 * and add it to PARTS. Then read and write `localStorage[part.slot(parcelId)]` with JSON; nothing else. It is then saved,
 * opened, set aside and replaced with its project. Big files (photos) do not go in the text: store them with
 * `putFile(parcelId, sha256, bytes)` of src/import/store.ts and name them in `files`.
 *
 * A part that is unknown here, too big or damaged never breaks the project: it is kept as it came and written back.
 */

import { existingPart } from '../analysis/existing/part';
import { documentPart } from '../document/saved';
import { fieldPart } from '../fielddata/part';
import { synthesisPart } from '../synthesis-sheet/part';
import { eyePart } from '../studies/eye';
import { studiesPart } from '../studies/part';
import { sunsPart } from '../studies/suns';
import type { Asset } from '../library/asset';
import type { Pt } from '../volume/frame';
import { plantsPart } from '../volume/plant';
import { limitsPart } from '../volume/limits';
import { terrainPart } from '../volume/terrain/part';
import { variantsPart } from '../volume/variants-part';

export interface Part<T = unknown> {
  /** In the file, for ever: small letters and hyphens. */
  name: string;
  /** For the person, with its article: « le relevé ». */
  label: string;
  /** Raised when what is written can no longer be read by an older Polis. */
  version: number;
  /** Characters of its text. A whole project holds 2,000,000. */
  maxText: number;
  /** Where the browser keeps it. */
  slot(parcelId: string): string;
  /** From any file: known fields only, each checked; null when it cannot be read. What it returns is what is written, and reads again to the same. */
  read(data: unknown, version: number): T | null;
  /** The files it names. */
  files?(data: T): Asset[];
}
/** As written in the file. */
export interface Written { name: string; version: number; data: unknown }

const point = (v: unknown): v is Pt => Array.isArray(v) && v.length === 2 && v.every((c) => typeof c === 'number' && Math.abs(c) < 1000);
const cutLine: Part<{ a: Pt; b: Pt }> = {
  name: 'coupe', label: 'la ligne de coupe', version: 1, maxText: 200, slot: (id) => `polis.volume-cut.${id}`,
  read(v) {
    const { a, b } = (v ?? {}) as { a?: unknown; b?: unknown };
    return point(a) && point(b) && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.1 ? { a: [a[0], a[1]], b: [b[0], b[1]] } : null;
  },
};

export const PARTS: Part[] = [cutLine, fieldPart, synthesisPart, documentPart, variantsPart, existingPart, plantsPart, terrainPart, studiesPart, eyePart, sunsPart, limitsPart];

const MAX_PARTS = 40;
/** Together, what is kept without being understood: as much as the text of a whole project, so nothing is dropped for its size. */
const MAX_ASIDE = 2_000_000;

const find = (name: unknown, parts: Part[]) => parts.find((p) => p.name === name);
function understood(w: Written, parts: Part[]): unknown {
  const part = find(w.name, parts);
  if (!part || w.version > part.version || JSON.stringify(w.data).length > part.maxText) return null;
  try {
    const data = part.read(w.data, w.version);
    // What is written must be read again.
    return data !== null && JSON.stringify(data).length <= part.maxText ? data : null;
  } catch { return null; }
}

/** `parts` can be used; `aside` cannot, and is kept. `dropped`: something that could not even be kept. */
export function readParts(v: unknown, known = PARTS): { parts: Written[]; aside: Written[]; dropped: boolean } {
  const [parts, aside]: Written[][] = [[], []];
  let dropped = v != null && !Array.isArray(v);
  let room = MAX_ASIDE;
  for (const [i, x] of (Array.isArray(v) ? v : []).entries()) {
    const { name, version, data } = (x ?? {}) as Partial<Written>;
    if (i >= MAX_PARTS || typeof name !== 'string' || !/^[a-z][a-z-]{0,29}$/.test(name) || !Number.isInteger(version) || version! < 1 || data == null) { dropped = true; continue; }
    const w: Written = { name, version: version!, data };
    const good = parts.some((p) => p.name === name) ? null : understood(w, known);
    if (good !== null) parts.push({ name, version: find(name, known)!.version, data: good });
    else if ((room -= JSON.stringify(data).length) >= 0) aside.push(w);
    else dropped = true;
  }
  return { parts, aside, dropped };
}
export const labels = (list: Written[], known = PARTS): string => [...new Set(list.map((w) => find(w.name, known)?.label ?? `« ${w.name} »`))].join(', ');

// --- in the browser --------------------------------------------------------------

const asideSlot = (id: string) => `polis.parts-aside.${id}`;
export const partKeys = (id: string, known = PARTS): string[] => [...known.map((p) => p.slot(id)), asideSlot(id)];

function json(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
/** What this browser holds, for the file. */
export function storedParts(id: string, known = PARTS): Written[] {
  const mine = known.flatMap((p): Written[] => { const data = json(p.slot(id)); return data === null ? [] : [{ name: p.name, version: p.version, data }]; });
  const { parts } = readParts(mine, known);
  const kept = json(asideSlot(id));
  return [...parts, ...(Array.isArray(kept) ? (kept as Written[]) : [])];
}
/** Parts whose text here cannot be read. */
export const unreadParts = (id: string, known = PARTS): Part[] =>
  known.filter((p) => localStorage.getItem(p.slot(id)) !== null && !readParts([{ name: p.name, version: p.version, data: json(p.slot(id)) }], known).parts.length);

export function rawParts(id: string, from: Written[] | undefined, known = PARTS): Record<string, string | null> {
  const { parts, aside } = readParts(from ?? [], known);
  return {
    ...Object.fromEntries(known.map((p) => { const w = parts.find((x) => x.name === p.name); return [p.slot(id), w ? JSON.stringify(w.data) : null]; })),
    [asideSlot(id)]: aside.length ? JSON.stringify(aside) : null,
  };
}

/** The files named by the parts of a project. */
export const partFiles = (list: Written[], known = PARTS): Asset[] => {
  const all = readParts(list, known).parts.flatMap((w) => find(w.name, known)!.files?.(w.data) ?? []);
  return all.filter((a, i) => all.findIndex((b) => b.sha256 === a.sha256) === i);
};
/** Files that work here still needs; null when a part kept without being understood may name any. */
export function neededFiles(raws: Record<string, string | null>[], id: string, known = PARTS): Set<string> | null {
  const out = new Set<string>();
  for (const raw of raws) {
    if (raw[asideSlot(id)]) return null;
    for (const p of known) {
      const text = raw[p.slot(id)];
      if (!text || !p.files) continue;
      try { for (const a of partFiles([{ name: p.name, version: p.version, data: JSON.parse(text) }], known)) out.add(a.sha256); } catch { return null; }
    }
  }
  return out;
}
