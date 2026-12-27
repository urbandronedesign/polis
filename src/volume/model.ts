/**
 * The one project model of the volume workshop. The plan and the 3D scene only
 * read it; every edit goes through it, so one undo reverses both views.
 */

import type { Pt } from './frame';
import { MAX_LEVELS, byId, carriedBy, coverOf, floorsOf, ringsOf, topOf, type Block } from './blocks';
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
}

/** What is picked: a block, and possibly one of its floors and one wall of one of its rings. */
export interface Pick {
  block: number;
  level?: number;
  ring?: number;
  wall?: number;
}

export interface Model {
  readonly project: Project;
  readonly selected: Pick | null;
  /** One undoable step. Refused (false) when it changes or removes a volume a finger holds. */
  edit(patch: Partial<Project>): boolean;
  /** Live change during a drag; `endDrag` turns the whole drag into one step. */
  drag(patch: Partial<Project>): void;
  endDrag(): void;
  /** Keeps a live change without an undo step (values set by the app, not the user). */
  forgetDrag(): void;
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
  subscribe(fn: () => void): void;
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

export function createModel(initial: Project): Model {
  let project = initial;
  let selected: Pick | null = null;
  let before: Project | null = null;
  let past: Project[] = [];
  let future: Project[] = [];
  const subs: (() => void)[] = [];
  const holds = new Set<{ block: number; finger: boolean }>();
  const tell = () => subs.forEach((f) => f());
  const push = (p: Project) => {
    past = [...past.slice(-199), p];
    future = [];
  };
  const model: Model = {
    get project() { return project; },
    // An undo can remove what was picked.
    get selected() {
      const b = selected && byId(project.blocks, selected.block);
      if (!b) return null;
      const { ring, wall, level } = selected!;
      return (wall !== undefined && !(wall < (ringsOf(b)[ring ?? 0]?.length ?? 0))) || (level !== undefined && level >= b.levels) ? { block: b.id } : selected;
    },
    edit(patch) {
      const next = patch.blocks;
      if (next && model.busy() && project.blocks.some((b) => model.isHeld(b.id) && byId(next, b.id) !== b)) return false;
      model.endDrag();
      push(project);
      project = { ...project, ...patch };
      tell();
      return true;
    },
    drag(patch) {
      before ??= project;
      project = { ...project, ...patch };
      tell();
    },
    endDrag() {
      const from = before;
      before = null;
      if (!from || from === project) return;
      push(from);
      tell(); // there is now something to undo
    },
    forgetDrag() { before = null; },
    hold(block, finger = false) {
      const h = { block, finger };
      holds.add(h);
      if (finger) tell();
      return () => { if (holds.delete(h) && finger) tell(); };
    },
    busy: () => [...holds].some((h) => h.finger),
    isHeld: (block) => [...holds].some((h) => h.block === block || carriedBy(project.blocks, h.block).has(block)),
    select(w) {
      if (JSON.stringify(w) === JSON.stringify(selected)) return;
      selected = w;
      tell();
    },
    // Under a drag, by mouse too, an older drawing would look like volumes removed by someone else (`ownChange`).
    undo() {
      if (holds.size) return false;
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
      const p = future.pop();
      if (!p) return false;
      past.push(project);
      project = p;
      tell();
      return true;
    },
    canUndo: () => past.length > 0 && !model.busy(),
    canRedo: () => future.length > 0 && !model.busy(),
    subscribe: (f) => void subs.push(f),
  };
  return model;
}

export const heightOf = (p: Project) => Math.max(0, ...p.blocks.map(topOf));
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

/** Each level is checked with the setback required at the height of its TOP. */
export function testLevels(p: Project, parcel: Pt[]): TestLevel[] {
  if (!p.testRule || !p.testSides.length) return [];
  return floorsOf(p.blocks).map(({ name, z, top, rings }) => {
    const setback = testSetback(top);
    const region = setbackRegion(parcel, p.testSides, setback);
    return { name, z, top, setback, region, excess: areaOutsideAll(rings, region) };
  });
}
