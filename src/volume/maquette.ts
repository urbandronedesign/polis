/**
 * What a card model of the site shows besides buildings: streets and water (IGN BD TOPO), parks and trees
 * (OpenStreetMap), and the trees IGN's survey measured. No photo. Asked for only when the style is first chosen.
 */

import { fetchStreetsAndWater, type Layer, type Street } from '../context/data';
import type { Poly } from '../context/geo';
import { greenQuery, overpass, readGreens, type Green } from '../context/themes/environnement/green';
import type { Frame, Pt } from './frame';
import { CELL, N, cellAt, centreOf, type Survey } from './roofs';
import { HALF, groundAt, type Ground } from './site3d';

/** Fixed, whatever the theme: a card model is white. */
export const CARD = {
  table: '#d3d1cb', base: '#f1efea', street: '#dcd9d2', green: '#d5dcc6', water: '#c3d3da', side: '#c9c5bb',
  block: '#ffffff', existing: '#cfc9bb', edge: '#aaa598', tree: '#c3ceb1', trunk: '#a89f8c',
};

export interface OsmTree { at: Pt; height: number | null }
export interface Tree { at: Pt; height: number; known: boolean }
export interface Decor {
  streets: Street[];
  water: Poly[];
  greens: Green[];
  trees: OsmTree[];
  /** Sources that did not answer. */
  missing: string[];
}

/** A tree nobody measured is drawn this high, and counted as such. */
export const USUAL = 8;
const LEAST = 4;

/** Trees as single points; `height` when a mapper gave it in metres. */
export function readTrees(j: unknown, frame: Frame): OsmTree[] {
  const all = (j as { elements: { type: string; lat?: number; lon?: number; tags?: Record<string, string> }[] }).elements;
  return all.filter((e) => e.type === 'node' && e.tags?.natural === 'tree' && e.lat !== undefined && e.lon !== undefined).map((e) => {
    const h = /^(\d+(?:\.\d+)?)\s*m?$/.exec(e.tags!.height ?? '');
    return { at: frame.toLocal([e.lon!, e.lat!]), height: h && +h[1] >= 1 && +h[1] <= 60 ? +h[1] : null };
  });
}

const within = ([x, y]: Pt) => Math.max(Math.abs(x), Math.abs(y)) < HALF - 1;

/** Mapped trees at the height IGN measured there, then the measured trees nobody mapped (courtyards, gardens). */
export function treesOf(mapped: OsmTree[], survey: Survey | null, ground: Ground | null): Tree[] {
  const out: Tree[] = [];
  const taken = new Uint8Array(survey ? N * N : 0);
  const high = (i: number) => survey!.z[i] - groundAt(ground!, centreOf(i));
  const around = (p: Pt, metres: number, f: (i: number) => void) => {
    const k = Math.ceil(metres / CELL);
    for (let r = -k; r <= k; r++) {
      for (let c = -k; c <= k; c++) {
        const i = r * r + c * c <= k * k ? cellAt([p[0] + c * CELL, p[1] + r * CELL]) : -1;
        if (i >= 0) f(i);
      }
    }
  };
  const real = !!survey && !!ground;
  for (const t of mapped) {
    if (!within(t.at)) continue;
    let h = 0;
    if (real) around(t.at, 2, (i) => { if (survey!.trees[i]) h = Math.max(h, high(i)); });
    const height = h || t.height;
    out.push({ at: t.at, height: height || USUAL, known: !!height });
    if (real) around(t.at, 5, (i) => { taken[i] = 1; });
  }
  if (!real) return out;
  const tops: [number, number][] = [];
  survey!.trees.forEach((v, i) => {
    if (!v || taken[i]) return;
    const h = high(i);
    if (h >= LEAST) tops.push([i, h]);
  });
  for (const [i, h] of tops.sort((a, b) => b[1] - a[1])) {
    const at = centreOf(i);
    if (taken[i] || !within(at)) continue;
    out.push({ at, height: h, known: true });
    around(at, Math.max(3, h * 0.35), (k) => { taken[k] = 1; });
  }
  return out;
}

export async function loadDecor(frame: Frame): Promise<Decor> {
  const box = { x0: -HALF, y0: -HALF, x1: HALF, y1: HALF };
  const [w, s] = frame.toLonLat([-HALF, -HALF]);
  const [e, n] = frame.toLonLat([HALF, HALF]);
  const missing: string[] = [];
  const items = <T>(l: Layer<T>, name: string): T[] => {
    if (l.ok) return l.items;
    missing.push(name);
    return [];
  };
  const [plan, osm] = await Promise.all([
    fetchStreetsAndWater(frame, box),
    overpass(greenQuery({ s, w, n, e }, 'node[natural=tree];')).then((j) => ({ greens: readGreens(j, frame).greens, trees: readTrees(j, frame) }))
      .catch(() => null),
  ]);
  if (!osm) missing.push('arbres et parcs (OpenStreetMap)');
  return { streets: items(plan.streets, 'rues (IGN)'), water: items(plan.water, 'eau (IGN)'), greens: osm?.greens ?? [], trees: osm?.trees ?? [], missing };
}

/** The base seen from above, north up: laid on the ground of the 3D view. */
export function paintBase(d: Decor, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const k = size / (2 * HALF);
  const path = (r: Pt[]) => r.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo']((x + HALF) * k, (HALF - y) * k));
  const areas = (polys: Poly[], fill: string) => {
    c.fillStyle = fill;
    for (const p of polys) {
      c.beginPath();
      for (const r of [p.ring, ...p.holes]) { path(r); c.closePath(); }
      c.fill('evenodd');
    }
  };
  c.fillStyle = CARD.base;
  c.fillRect(0, 0, size, size);
  areas(d.greens.flatMap((g) => g.polys), CARD.green);
  areas(d.water, CARD.water);
  c.strokeStyle = CARD.street;
  c.lineCap = c.lineJoin = 'round';
  // A street of unknown width is left out rather than given one.
  for (const s of d.streets) {
    if (!s.width) continue;
    c.lineWidth = s.width * k;
    c.beginPath();
    path(s.line);
    c.stroke();
  }
  return canvas;
}

export function decorNote(d: Decor, trees: Tree[], surveyed: boolean): string {
  const guessed = trees.filter((t) => !t.known).length;
  return [
    `Rues et eau : IGN BD TOPO. Parcs : © contributeurs OpenStreetMap. ${trees.length} arbres : OpenStreetMap${surveyed ? ' et relevé IGN LiDAR HD' : ''}, forme schématique`
      + `${guessed ? `, dont ${guessed} sans hauteur connue dessinés à ${USUAL} m` : ''}.`,
    d.missing.length ? `Non récupéré : ${d.missing.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}
