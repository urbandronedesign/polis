/**
 * The one project model of the volume workshop. The plan and the 3D scene only
 * read it; every edit goes through it, so one undo reverses both views.
 */

import { readBays } from './bays';
import type { Pt } from './frame';
import { MAX_LEVELS, byId, carriedBy, coverOf, floorsOf, lowOf, refusal, ringsOf, settle, slabsOf, summitOf, topOf, type Block } from './blocks';
import { withGroups } from './edits';
import type { Plant } from './plant';
import { readPitch } from './pitch';
import { areaOutsideAll, setbackRegion, testSetback } from './shape';

export interface Project {
  blocks: Block[];
  /** Altitude (m NGF) of the lowest floor. */
  baseZ: number;
  /** Test case (L ≥ H/2, min 3 m): a demonstration, never the parcel's PLU. */
  testRule: boolean;
  testSides: number[];
  /** Neighbouring buildings taken away for the study (BD TOPO identifiers). */
  hidden?: string[];
  /** Trees planted by the student (plant.ts). In memory only: kept and saved beside the drawing, never in it. */
  plants?: Plant[];
}

/** What is picked: a block, and possibly one of its floors and one wall of one of its rings. */
export interface Pick {
  block: number;
  level?: number;
  ring?: number;
  wall?: number;
  /** One corner of that ring: an upright edge. */
  corner?: number;
  /** Other whole volumes picked with this one. */
  also?: number[];
}

/** `start`: the volumes when the drag under way began; `was`: those before this change. A level for ±0,00, or the volumes at other heights. */
export type LevelRule = (blocks: Block[], start: Block[] | undefined, was: Block[]) => number | Block[] | null;

export interface Model {
  readonly project: Project;
  /** Without what `preview` only shows: what is saved, and what goes out. */
  readonly settled: Project;
  /**
   * Shows a change that is neither kept, saved nor undoable. Null, or anything else that changes the drawing, by anyone, takes it
   * back first. One exception: volumes shown at another place and then drawn on. The hand worked from what it saw, so that place is
   * kept, as a step of its own, and the change comes after it. False when a volume is held, or when it could not be saved.
   */
  preview(patch: Partial<Project> | null): boolean;
  readonly selected: Pick | null;
  /** Another drawing in the place of this one, with an « Annuler » of its own. False when a volume is held. */
  load(p: Project): boolean;
  /** Changes when another drawing is loaded: the same number is then another volume. */
  readonly era: number;
  /** One more reason to refuse a change, in words: the proposals must all be saved together (studies/shelf.ts). */
  limit(f: ((patch: Partial<Project>) => string | null) | null): void;
  /** One undoable step. Refused (false, and `why` says it) when it touches a volume a finger holds, or could not be saved and opened again. */
  edit(patch: Partial<Project>): boolean;
  /** Live change during a drag; `endDrag` turns the whole drag into one step. Refused when it could not be saved. */
  drag(patch: Partial<Project>): boolean;
  /** Why the last change was refused, for people to read. */
  why(): string;
  endDrag(): void;
  /** Keeps a live change without an undo step (values set by the app, not the user). */
  forgetDrag(): void;
  /** A gesture given up: `back` is the drawing without it. Nothing is left to undo when nobody else drew meanwhile. */
  dropDrag(back: Block[]): void;
  /** A finger, or the mouse, is on this volume; returns how to let go. */
  hold(block: number, finger?: boolean): () => void;
  /** A finger holds a volume: undo, redo and erase wait. A mouse cannot press a button while it drags. */
  busy(): boolean;
  /** Held, or standing on a volume that is held. */
  isHeld(block: number): boolean;
  select(pick: Pick | null): void;
  /** False when there was nothing to undo, or when it must wait. */
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /** The lowest floor follows the volumes, inside each change: sliding a building and its new level are one step. Null: it stays. */
  follow(rule: LevelRule | null): void;
  /** Returns how to stop listening. */
  subscribe(fn: () => void): () => void;
}

export { MAX_LEVELS };

/** A building of identical floors. */
export const oneBlock = (outline: Pt[], levels: number, floorH: number): Block[] => [{ id: 1, outline, holes: [], from: 0, levels, floorH }];

/** A drawing saved before volumes could be stacked was one outline, repeated. */
export function upgrade(saved: Project | (Omit<Project, 'blocks'> & { outline: Pt[]; levels: number; floorH: number })): Project {
  if ('blocks' in saved) return saved;
  const { outline, levels, floorH, ...rest } = saved;
  return { ...rest, blocks: oneBlock(outline, levels, floorH) };
}

/** A sloped roof that cannot be read would stop the whole workshop: its volume stays, with a flat one (as `readDrawing` does for a file). `lost`: how many. */
export function mendRoofs(read: Project): { project: Project; lost: number } {
  // Marks of windows that cannot be read are only to be made again.
  const p = read.blocks.some((b) => b.bays) ? { ...read, blocks: read.blocks.map((b) => (b.bays ? { ...b, bays: readBays(b.bays) } : b)) } : read;
  const bad = p.blocks.filter((b) => b.roof && !readPitch(b.roof));
  return bad.length ? { project: { ...p, blocks: p.blocks.map((b) => (bad.includes(b) ? { ...b, roof: undefined } : b)) }, lost: bad.length } : { project: p, lost: 0 };
}

export function createModel(initial: Project): Model {
  let project = initial;
  let selected: Pick | null = null;
  let before: Project | null = null;
  /** The drawing under a preview. */
  let under: Project | null = null;
  const lift = (): boolean => {
    if (!under) return false;
    project = under;
    under = null;
    return true;
  };
  /** Volumes shown elsewhere than they are. */
  const placed = () => !!under && under.blocks !== project.blocks;
  /** Before a change: what is shown becomes a step when the change was made from it, and goes away otherwise. */
  const settleShown = (patch: Partial<Project>): void => {
    if (!placed() || !(patch.blocks || holds.size)) { lift(); return; }
    push(under!);
    under = null;
  };
  let past: Project[] = [];
  let future: Project[] = [];
  const subs = new Set<() => void>();
  let no = '';
  const HELD = 'Quelqu’un tient ce volume.';
  const unsaved = (p: Partial<Project>) => (p.baseZ !== undefined && !(p.baseZ >= -500 && p.baseZ <= 9000) ? 'Altitude impossible : de −500 à 9 000 m.' : (p.blocks && refusal(p.blocks, project.blocks)) || tooMuch?.(p) || null);
  let tooMuch: ((patch: Partial<Project>) => string | null) | null = null;
  let era = 0;
  let rule: LevelRule | null = null;
  /** After a change of the volumes only: a level given with them is kept. */
  const levelled = (p: Project, patch: Partial<Project>, was: Block[]): Project => {
    const z = rule && patch.blocks && patch.baseZ === undefined ? rule(p.blocks, before?.blocks, before?.blocks ?? was) : null;
    if (Array.isArray(z)) return z === p.blocks ? p : { ...p, blocks: z };
    return z === null || z === p.baseZ ? p : { ...p, baseZ: z };
  };
  const holds = new Set<{ block: number; finger: boolean }>();
  const tell = () => subs.forEach((f) => f());
  const push = (p: Project) => {
    past = [...past.slice(-199), p];
    future = [];
  };
  const model: Model = {
    get project() { return project; },
    get settled() { return under ?? project; },
    preview(patch) {
      if (holds.size && (patch || placed())) { no = HELD; return false; }
      if (!patch) { if (lift()) tell(); return true; }
      const bad = unsaved(patch);
      if (bad) { no = bad; return false; }
      model.endDrag();
      under ??= project;
      project = { ...under, ...patch };
      tell();
      return true;
    },
    // An undo can remove what was picked.
    get selected() {
      const b = selected && byId(project.blocks, selected.block);
      if (!b) return null;
      const { ring, wall, level, corner, also } = selected!;
      const size = ringsOf(b)[ring ?? 0]?.length ?? 0;
      if ((wall ?? corner ?? -1) >= size || (level !== undefined && level >= b.levels)) return { block: b.id };
      const left = also?.filter((i) => byId(project.blocks, i));
      return !also || left!.length === also.length ? selected : { block: b.id, ...(left!.length ? { also: left } : {}) };
    },
    edit(patch) {
      const next = patch.blocks;
      if (next && model.busy() && project.blocks.some((b) => model.isHeld(b.id) && byId(next, b.id) !== b)) { no = HELD; return false; }
      const bad = unsaved(patch);
      if (bad) { no = bad; return false; }
      settleShown(patch);
      model.endDrag();
      push(project);
      project = levelled({ ...project, ...patch, ...(next ? { blocks: settle(next) } : {}) }, patch, project.blocks);
      tell();
      return true;
    },
    drag(patch) {
      const bad = unsaved(patch);
      if (bad) { no = bad; return false; }
      settleShown(patch);
      before ??= project;
      project = levelled({ ...project, ...patch }, patch, project.blocks);
      tell();
      return true;
    },
    endDrag() {
      const from = before;
      before = null;
      if (!from || from === project) return;
      // Brought back to where it was: nothing to undo.
      if ((Object.keys({ ...from, ...project }) as (keyof Project)[]).every((k) => (k === 'blocks' ? project.blocks.length === from.blocks.length && project.blocks.every((b, i) => b === from.blocks[i]) : project[k] === from[k]))) {
        project = from;
        tell();
        return;
      }
      push(from);
      const flat = settle(project.blocks);
      if (flat !== project.blocks) project = { ...project, blocks: flat };
      // What stands on the lowest floor may have changed: read again once the hand has let go. A level given by hand is kept.
      if (project.blocks !== from.blocks) project = levelled(project, { blocks: project.blocks }, from.blocks);
      tell(); // there is now something to undo
    },
    forgetDrag() { before = null; },
    dropDrag(back) {
      const from = before;
      if (!from) return;
      const same = back.length === from.blocks.length && back.every((b, i) => b === from.blocks[i]);
      project = same ? from : levelled({ ...project, blocks: back }, { blocks: back }, from.blocks);
      if (same) before = null;
      else model.endDrag();
      tell();
    },
    hold(block, finger = false) {
      const h = { block, finger };
      holds.add(h);
      // Volumes shown elsewhere stay under the hand: a touch alone neither keeps them nor sends them back.
      if ((!placed() && lift()) || finger) tell();
      return () => { if (holds.delete(h) && finger) tell(); };
    },
    busy: () => [...holds].some((h) => h.finger),
    isHeld: (block) => [...holds].some((h) => h.block === block || carriedBy(project.blocks, h.block).has(block)),
    select(w) {
      if (w && w.wall === undefined && w.corner === undefined) {
        const all = withGroups(project.blocks, [w.block, ...(w.also ?? [])]);
        const { also: _, ...one } = w;
        w = all.length > 1 ? { ...one, also: all.slice(1) } : one;
      }
      if (JSON.stringify(w) === JSON.stringify(selected)) return;
      selected = w;
      tell();
    },
    // Under a drag, by mouse too, an older drawing would look like volumes removed by someone else (`ownChange`).
    undo() {
      if (holds.size) return false;
      // The last thing done was to show it.
      if (lift()) { tell(); return true; }
      model.endDrag();
      const p = past.pop();
      if (!p) return false;
      future.push(project);
      project = p;
      tell();
      return true;
    },
    redo() {
      if (holds.size) return false;
      if (lift()) tell();
      const p = future.pop();
      if (!p) return false;
      past.push(project);
      project = p;
      tell();
      return true;
    },
    follow(f) { rule = f; },
    limit(f) { tooMuch = f; },
    get era() { return era; },
    load(p) {
      if (holds.size) { no = HELD; return false; }
      [project, under, before, selected, past, future] = [p, null, null, null, [], []];
      era++;
      tell();
      return true;
    },
    canUndo: () => (past.length > 0 || !!under) && !model.busy(),
    canRedo: () => future.length > 0 && !model.busy(),
    subscribe(f) { subs.add(f); return () => { subs.delete(f); }; },
    why: () => no,
  };
  return model;
}

/** To the ridge when a roof slopes. From the lowest platform when there are several. */
export const heightOf = (p: Project) => Math.max(0, ...p.blocks.map(summitOf).map((z) => z - lowOf(p.blocks)));
export const eavesOf = (p: Project) => Math.max(0, ...p.blocks.map(topOf).map((z) => z - lowOf(p.blocks)));
/** Ground covered by the volumes, overhangs included. */
export const footprintOf = (p: Project) => coverOf(p.blocks);
export const floorAreaOf = (p: Project) => floorsOf(p.blocks).reduce((s, f) => s + f.area, 0);

export interface TestLevel {
  name: string;
  z: number;
  top: number;
  setback: number;
  region: Pt[][];
  /** m² of this level inside the forbidden strip. */
  excess: number;
}

/** Each level is checked with the setback required at the height of its TOP, from the lowest platform. A real rule may start from the natural ground, lower still. */
export function testLevels(p: Project, parcel: Pt[]): TestLevel[] {
  if (!p.testRule || !p.testSides.length) return [];
  const low = lowOf(p.blocks);
  return slabsOf(p.blocks).map(({ name, z, top, rings }) => {
    const setback = testSetback(top - low);
    const region = setbackRegion(parcel, p.testSides, setback);
    return { name, z, top, setback, region, excess: areaOutsideAll(rings, region) };
  });
}
