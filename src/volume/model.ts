/**
 * The one project model of the volume workshop. The plan and the 3D scene only
 * read it; every edit goes through it, so one undo reverses both views.
 */

import { signedArea, type Pt } from './frame';
import { areaOutside, setbackRegion, testSetback } from './shape';

export interface Project {
  outline: Pt[];
  levels: number;
  floorH: number;
  /** Altitude (m NGF) of the lowest floor. */
  baseZ: number;
  /** Test case (L ≥ H/2, min 3 m): a demonstration, never the parcel's PLU. */
  testRule: boolean;
  testSides: number[];
}

export interface Model {
  readonly project: Project;
  readonly selected: number | null;
  /** One undoable step. */
  edit(patch: Partial<Project>): void;
  /** Live change during a drag; `endDrag` turns the whole drag into one step. */
  drag(patch: Partial<Project>): void;
  endDrag(): void;
  /** Keeps a live change without an undo step (values set by the app, not the user). */
  forgetDrag(): void;
  select(wall: number | null): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  subscribe(fn: () => void): void;
}

export const MAX_LEVELS = 20;

export function createModel(initial: Project): Model {
  let project = initial;
  let selected: number | null = null;
  let before: Project | null = null;
  let past: Project[] = [];
  let future: Project[] = [];
  const subs: (() => void)[] = [];
  const tell = () => subs.forEach((f) => f());
  const push = (p: Project) => {
    past = [...past.slice(-199), p];
    future = [];
  };
  const model: Model = {
    get project() { return project; },
    get selected() { return selected; },
    edit(patch) {
      model.endDrag();
      push(project);
      project = { ...project, ...patch };
      tell();
    },
    drag(patch) {
      before ??= project;
      project = { ...project, ...patch };
      tell();
    },
    endDrag() {
      if (before && before !== project) push(before);
      before = null;
    },
    forgetDrag() { before = null; },
    select(w) {
      if (w === selected) return;
      selected = w;
      tell();
    },
    undo() {
      model.endDrag();
      const p = past.pop();
      if (!p) return;
      future.push(project);
      project = p;
      tell();
    },
    redo() {
      const p = future.pop();
      if (!p) return;
      past.push(project);
      project = p;
      tell();
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    subscribe: (f) => void subs.push(f),
  };
  return model;
}

export const heightOf = (p: Project) => p.levels * p.floorH;
export const footprintOf = (p: Project) => signedArea(p.outline);

export interface TestLevel {
  level: number;
  setback: number;
  region: Pt[][];
  /** m² of this level inside the forbidden strip. */
  excess: number;
}

/** Each level is checked with the setback required at the height of its TOP. */
export function testLevels(p: Project, parcel: Pt[]): TestLevel[] {
  if (!p.testRule || !p.testSides.length) return [];
  return Array.from({ length: p.levels }, (_, level) => {
    const setback = testSetback((level + 1) * p.floorH);
    const region = setbackRegion(parcel, p.testSides, setback);
    return { level, setback, region, excess: areaOutside(p.outline, region) };
  });
}
