/**
 * The working copy of a parcel: everything one project keeps in this browser, taken together and replaced together.
 * It is what the workshop, the brief and the map read and write; the library (src/library/desk.ts) holds the projects.
 */

import { loadBrief, type Brief } from '../brief/brief';
import { keep } from '../data/keep';
import { modelsKey, savedList, saveList } from '../import/store';
import type { ParcelDossier } from '../plu/fetch';
import { fromFile, loadTyped, saveTyped, toFile } from '../plu/typed';
import { cutKey, storedCut } from '../realistic/cut';
import { scanKey, storedScan } from '../splat/saved';
import { openWorkshopHandle } from '../volume/handle';
import { upgrade } from '../volume/model';
import { readVariants, variantsPart, variantsSlot, type Variants } from '../volume/variants-part';
import { pointInside, readDrawing, shapesGone, type Drawing, type ProjectFile } from './file';
import { labels, partKeys, rawParts, storedParts, unreadParts, type Written } from './parts';
import { openOn, workKeyOf, type Open } from './pointer';

/** The text of each key, as the browser holds it. */
export type Raw = Record<string, string | null>;

const drawingKey = (id: string) => `polis.volume.${id}`;
const briefKey = (id: string) => `polis.brief.${id}`;
const streetKey = (id: string) => `polis.voie.${id}`;
const openKey = (id: string) => `polis.open.${id}`;
const typedKey = (id: string, open: Pick<Open, 'id'> | null) => `polis.saisie.${workKeyOf(id, open)}`;
const keysOf = (id: string) => [drawingKey(id), briefKey(id), streetKey(id), cutKey(id), scanKey(id), modelsKey(id), ...partKeys(id), typedKey(id, openOn(id)), openKey(id)];

export function storedDrawing(id: string): Drawing | null {
  try {
    const s = JSON.parse(localStorage.getItem(drawingKey(id)) ?? 'null') as Drawing | null;
    return s && readDrawing({ corners: s.corners, project: upgrade(s.project) });
  } catch {
    return null;
  }
}
/** A free shape kept here that cannot be read: `storedDrawing` then gives its volume without it. */
function shapeUnread(id: string): boolean {
  try { return shapesGone(JSON.parse(localStorage.getItem(drawingKey(id)) ?? 'null'), storedDrawing(id)) > 0; } catch { return false; }
}
export const storedStreet = (id: string): number | null => Number(localStorage.getItem(streetKey(id))) || null;

/** What the open workshop holds is the truth, even when the browser was too full to keep it. */
function liveDrawing(id: string): Drawing | null {
  const open = openWorkshopHandle();
  return open?.parcelId === id ? open.drawing() : null;
}
/**
 * The other variant of the open workshop, when the browser could not keep it: the drawing above is then the one just shown, and
 * the variant kept is that same one, so the other would be lost. Undefined: what is kept is right (or damaged, and left alone).
 */
function liveVariants(id: string): Variants | null | undefined {
  const open = openWorkshopHandle();
  const project = open?.parcelId === id ? open.model?.settled : undefined;
  if (!project) return undefined;
  const now = project.variants ?? null;
  const text = localStorage.getItem(variantsSlot(id));
  if (text === (now && JSON.stringify(now))) return undefined;
  let kept: Variants | null = null;
  try { kept = readVariants(JSON.parse(text ?? 'null')); } catch { /* damaged */ }
  // Compared as they are read: the order of the fields does not count.
  return JSON.stringify(kept) === JSON.stringify(readVariants(now)) ? undefined : now;
}
function partsNow(id: string): Written[] {
  const parts = storedParts(id);
  const other = liveVariants(id);
  if (other === undefined) return parts;
  const { name, version } = variantsPart;
  // One that this Polis cannot read is kept as it came.
  const rest = parts.filter((w) => !(w.name === name && w.version === version && readVariants(w.data)));
  return other ? [{ name, version, data: other }, ...rest] : rest;
}

export function rawWork(id: string): Raw {
  const raw = Object.fromEntries(keysOf(id).map((k) => [k, localStorage.getItem(k)]));
  const live = liveDrawing(id);
  // An empty workshop just opened is no work.
  if (live && (raw[drawingKey(id)] !== null || live.project.blocks.length)) raw[drawingKey(id)] = JSON.stringify(live);
  const other = liveVariants(id);
  if (other !== undefined) raw[variantsSlot(id)] = other && JSON.stringify(other);
  return raw;
}
/** Changes with the work, not with its number in the library. */
export const signature = (id: string): string => JSON.stringify([id, Object.entries(rawWork(id)).flatMap(([k, v]) => (
  // Nor when a model has been read for its SHA-256.
  k === openKey(id) ? [] : k === modelsKey(id) ? [JSON.stringify(savedList(id).map(({ sha256: _, size: __, ...m }) => m))] : [v]))]);

/** Anything here that a person did. The Google view writes its outline by itself: only a drawn one counts. */
export const hasWork = (id: string): boolean =>
  [briefKey(id), streetKey(id), scanKey(id), modelsKey(id), ...partKeys(id)].some((k) => localStorage.getItem(k) !== null) || rawWork(id)[drawingKey(id)] !== null || storedCut(id)?.cut.start === 'drawn' || loadTyped(id).length > 0;

/** What is kept here but could not be read, so not saved either. It must be set aside as it is, never replaced. */
export function unread(id: string): string[] {
  const has = (k: string) => localStorage.getItem(k) !== null;
  const count = (k: string): number => { try { return (JSON.parse(localStorage.getItem(k) ?? '[]') as unknown[]).length; } catch { return -1; } };
  return [
    has(drawingKey(id)) && !storedDrawing(id) && 'le dessin',
    storedDrawing(id) && shapeUnread(id) && 'une forme libre',
    has(briefKey(id)) && !loadBrief(id) && 'le brief',
    has(cutKey(id)) && !storedCut(id) && 'la découpe de la vue Google',
    has(scanKey(id)) && !storedScan(id) && 'le placement du scan 3D',
    count(modelsKey(id)) !== savedList(id).length && 'la liste des modèles',
    count(typedKey(id, openOn(id))) !== loadTyped(id).length && 'les règles saisies',
    labels(unreadParts(id).map((p) => ({ name: p.name, version: 1, data: 0 }))),
  ].filter((x) => typeof x === 'string' && x !== '') as string[];
}
/** Once `unread` work is set aside: what can be read of it stays, the rest goes, so that nothing is said twice. */
export function dropUnread(id: string): void {
  const drawing = storedDrawing(id);
  if (!drawing) localStorage.removeItem(drawingKey(id));
  else if (shapeUnread(id)) localStorage.setItem(drawingKey(id), JSON.stringify(drawing));
  if (!loadBrief(id)) localStorage.removeItem(briefKey(id));
  if (!storedCut(id)) localStorage.removeItem(cutKey(id));
  if (!storedScan(id)) localStorage.removeItem(scanKey(id));
  saveList(id, savedList(id));
  saveTyped(id, loadTyped(id));
  for (const p of unreadParts(id)) localStorage.removeItem(p.slot(id));
}

/** The project text of what is open on this parcel. Without its models (src/library/models.ts). */
export function gather(d: ParcelDossier, brief: Brief | null): ProjectFile {
  const { id, geometry } = d.parcel;
  const cut = storedCut(id);
  const scan = storedScan(id);
  const parts = partsNow(id);
  // From the browser, not from the screen: work found here is not shown before someone chooses it, and must still be saved whole.
  const typed = loadTyped(id);
  return {
    format: 'polis', version: 1, savedAt: new Date().toISOString(),
    parcel: { id, at: pointInside(geometry) },
    // The open workshop first: it is right even when the browser's storage is full.
    drawing: liveDrawing(id) ?? storedDrawing(id),
    brief: brief ?? loadBrief(id),
    streetWidthM: d.streetWidthM ?? storedStreet(id),
    ...(cut ? { cut } : {}),
    ...(scan ? { scan } : {}),
    ...(typed.length ? { typedRules: toFile(typed) } : {}),
    ...(parts.length ? { parts } : {}),
  };
}

/** `project` as this browser would hold it. A typed rule is confirmed only if it already was in this very project. `open` null: no project. */
export function rawOf(id: string, project: ProjectFile, open: Open | null, models: object[]): Raw {
  const text = (v: unknown) => (v ? JSON.stringify(v) : null);
  const typed = project.typedRules && fromFile(project.typedRules, loadTyped(id, only(typedKey(id, null), localStorage.getItem(typedKey(id, open)))));
  return {
    [drawingKey(id)]: text(project.drawing),
    [briefKey(id)]: text(project.brief && { ...project.brief, parcelId: id }),
    [streetKey(id)]: project.streetWidthM ? String(project.streetWidthM) : null,
    [cutKey(id)]: text(project.cut),
    [scanKey(id)]: text(project.scan),
    [modelsKey(id)]: models.length ? JSON.stringify(models) : null,
    ...rawParts(id, project.parts),
    [typedKey(id, open)]: typed?.length ? JSON.stringify(typed) : null,
    [openKey(id)]: text(open),
  };
}
/** A store that holds one key: the list is then read by the one function that checks it. */
const only = (key: string, value: string | null) => ({ getItem: (k: string) => (k === key ? value : null) }) as Storage;

/**
 * All of it, or nothing: false when the browser is full, and then everything is as it was. Never waits, so nobody sees half
 * of it. The pointer goes first and comes back last: cut off in between, what is here belongs to no project at all.
 */
export function replaceWork(id: string, next: Raw): boolean {
  const pointer = openKey(id);
  const before = Object.fromEntries(Object.keys(next).map((k) => [k, localStorage.getItem(k)]));
  const put = (raw: Raw) => {
    localStorage.removeItem(pointer);
    // What goes makes room for what comes.
    for (const [k, v] of Object.entries(raw)) if (v === null || localStorage.getItem(k) !== v) localStorage.removeItem(k);
    const all = Object.entries(raw).sort(([a], [b]) => Number(a === pointer) - Number(b === pointer));
    return all.every(([k, v]) => v === null || localStorage.getItem(k) === v || keep(k, v));
  };
  if (put(next)) return true;
  put(before);
  return false;
}
