/**
 * The drawn pictures of « Études »: plan masse and section of each proposal, in one frame, at one scale, on the same day and hour.
 * Pure: from what the workshop already holds. They are drawn again each time, so none can be older than its drawing.
 */

import { ACCENT, INK, PAPER } from '../context/classes';
import { modelLayers, projectLayers, sectionBody, sectionSpan, shadeGroup, siteLayers, type DrawnModel } from '../volume/drawings';
import type { Pt } from '../volume/frame';
import type { Decor, Tree } from '../volume/maquette';
import type { Project } from '../volume/model';
import type { Cut } from '../volume/section';
import type { Solid } from '../volume/shade';
import { inside } from '../volume/shape';
import type { Ground } from '../volume/site3d';
import { groundWith, type Finished } from '../volume/terrain/grade';
import { plantMarks } from '../volume/tree-draw';
import type { Eye } from './eye';

/** Size of a picture in its own units. */
export const PICTURE = { w: 480, h: 360 };
const n = (v: number): string => String(+v.toFixed(2));

export interface Around {
  parcel: Pt[][];
  /** Buildings as they stand in the study. */
  solids: Solid[];
  decor: Decor | null;
  /** Natural ground. */
  ground: Ground | null;
  sun: [number, number, number];
  winter: boolean;
  models: DrawnModel[];
}
/** One proposal, on its own ground. */
export interface Shown { project: Project; finished: Finished | null; /** Existing ones, then its own (`planted`). */ trees: Tree[] }

export interface Frame { x: number; y: number; w: number; h: number }
/** The parcel and what is round it, with the shape of a picture. */
export function frameOf(parcel: Pt[][], round = 32): Frame {
  const [xs, ys] = [0, 1].map((i) => parcel.flat().map((p) => p[i]));
  const [x0, x1, y0, y1] = [Math.min(...xs) - round, Math.max(...xs) + round, Math.min(...ys) - round, Math.max(...ys) + round];
  const w = Math.max(x1 - x0, ((y1 - y0) * PICTURE.w) / PICTURE.h, 96);
  const h = (w * PICTURE.h) / PICTURE.w;
  return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
}

const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${PICTURE.w * 2}" height="${PICTURE.h * 2}" viewBox="0 0 ${PICTURE.w} ${PICTURE.h}" font-family="'Segoe UI', Inter, Arial, sans-serif"><rect width="${PICTURE.w}" height="${PICTURE.h}" fill="${PAPER}"/>${body}</svg>`;
const ringOf = (r: Pt[]): string => (r.length > 2 ? `M${r.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}Z` : '');
/** An existing tree does not stand where a volume does. */
export const standingTrees = (s: Shown): Tree[] => s.trees.filter((t) => t.planted || !s.project.blocks.some((b) => inside(t.at, b.outline)));

/** What does not change from one proposal to the next is drawn once. */
export function planPictures(o: Around, f: Frame) {
  const mm = PICTURE.w / f.w;
  /** Widths in units of the picture. */
  const pen = (v: number) => n((v * 2.4) / mm);
  const near = (b: [number, number, number, number], m: number) => b[2] > f.x - m && b[0] < f.x + f.w + m && b[3] > f.y - m && b[1] < f.y + f.h + m;
  const solids = o.solids.filter((s) => near(s.box, 90));
  const site = siteLayers(solids, o.decor, [], o.ground, o.sun, pen, true);
  const models = modelLayers(o.models, solids, o.ground, o.sun, pen);
  /** In grey its roofs have the tone of the ground: the line tells them apart. */
  const own = (p: Project) => `<path d="${p.blocks.flatMap((b) => [b.outline, ...b.holes]).map(ringOf).join('')}" fill="none" stroke="${INK}" stroke-width="${pen(0.5)}" stroke-linejoin="round"/>`;
  return (s: Shown): string => {
    const ground = s.finished ? groundWith(s.finished) : o.ground;
    const trees = standingTrees(s).filter((t) => near([t.at[0], t.at[1], t.at[0], t.at[1]], 40));
    const wood = siteLayers([], null, trees, ground, o.sun, pen, false, { dot: 0.35, winter: o.winter });
    const p = projectLayers(s.project, solids, ground, o.sun, pen, '#a9c4da');
    return svg(`<g transform="matrix(${n(mm)} 0 0 ${n(-mm)} ${n(-f.x * mm)} ${n((f.y + f.h) * mm)})">${site.base}${shadeGroup(site.ground + wood.ground + p.ground + models.ground)}${site.roofs}${site.ridges}${shadeGroup(site.roofShade + p.roofShade + models.roofShade)}`
      + `<path d="${o.parcel.map(ringOf).join('')}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.3)}" stroke-dasharray="${pen(2.4)} ${pen(1)}"/>${models.body}${p.body}${own(s.project)}${wood.trees}${plantMarks(trees, 0.25, ACCENT)}</g>`);
  };
}

/** All of them on one level line and at one scale: the lowest ground and the highest roof of the lot set the frame. */
export function sectionPictures(o: Around, cut: Cut, all: Shown[]) {
  const input = (s: Shown) => ({ label: '', parcel: o.parcel, project: s.project, solids: o.solids, decor: null, trees: standingTrees(s), ground: o.ground, finished: s.finished, sun: o.sun, hour: '', models: o.models });
  const spans = all.flatMap((s) => { const x = sectionSpan(input(s), cut); return x ? [x] : []; });
  const span: [number, number] = [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))];
  const length = Math.hypot(cut.b[0] - cut.a[0], cut.b[1] - cut.a[1]);
  const mm = Math.min((PICTURE.w - 8) / length, (PICTURE.h - 60) / Math.max(12, span[1] - span[0]));
  return {
    /** Units of the picture per metre. */
    mm,
    draw: (s: Shown): string => svg(plainText(sectionBody({ ...input(s), span: spans.length ? span : undefined }, cut, { x: 0, y: 0, ...PICTURE }, mm, 3, 1))),
  };
}
/** At the size of a card words are dust: the figures are under the picture. */
const plainText = (s: string): string => s.replace(/<text\b[\s\S]*?<\/text>/g, '');

/** The pedestrian on the plan: where they stand, and what they see. */
export function eyeMark({ at, to }: Eye, f: Frame, half: number): string {
  const mm = PICTURE.w / f.w;
  const put = ([x, y]: Pt): Pt => [(x - f.x) * mm, (f.y + f.h - y) * mm];
  const [x, y] = put(at);
  const a = Math.atan2(put(to)[1] - y, put(to)[0] - x);
  const far = (d: number) => `${n(x + 90 * Math.cos(a + d))} ${n(y + 90 * Math.sin(a + d))}`;
  return `<path d="M${n(x)} ${n(y)}L${far(-half)}A90 90 0 0 1 ${far(half)}Z" fill="${ACCENT}" fill-opacity="0.2" stroke="${ACCENT}"/><circle cx="${n(x)}" cy="${n(y)}" r="7" fill="${ACCENT}" stroke="${PAPER}" stroke-width="2"/><circle cx="${n(x)}" cy="${n(y)}" r="1.6" fill="${INK}"/>`;
}
