/**
 * What a card model of the site shows besides buildings: streets and water (IGN BD TOPO), parks (OpenStreetMap),
 * trees (the city's register, OpenStreetMap, and those IGN's survey measured). No photo. Asked for only when first needed.
 */

import { fetchStreetsAndWater, type Layer, type Street } from '../context/data';
import type { Poly } from '../context/geo';
import { greenQuery, overpass, readGreens, type Green } from '../context/themes/environnement/green';
import { loadTrees, sourcesOf, type TreeData, type TreeRecord } from '../data/trees';
import { crownOf, middle, type Crown } from '../data/trees/crown';
import type { Frame, Pt } from './frame';
import { CELL, N, cellAt, centreOf, type Survey } from './roofs';
import { HALF, groundAt, type Ground } from './site3d';

/** Fixed, whatever the theme: a card model is white. */
export const CARD = {
  table: '#d3d1cb', base: '#f1efea', street: '#dcd9d2', green: '#d5dcc6', water: '#c3d3da', side: '#c9c5bb',
  block: '#ffffff', roof: '#ddd8cd', existingRoof: '#b9b2a2', existing: '#cfc9bb', edge: '#aaa598', tree: '#c3ceb1', trunk: '#a89f8c',
};

export interface Tree {
  at: Pt;
  /** Drawn height, m. When nobody knows it (`known` false), a short peg marks the place. */
  height: number;
  known: boolean;
  /** Top measured there by IGN's LiDAR, m. */
  lidar: number | null;
  /** What the register or OpenStreetMap says. Null: only the LiDAR saw it, so its species is not known. */
  record: TreeRecord | null;
  /** Null: nothing tells its size, the trunk alone is drawn. */
  crown: Crown | null;
  /** Planted in the project by the student (plant.ts), not an existing tree. `supposed`: a size nobody typed. */
  planted?: { id: number; supposed: { height: boolean; crown: boolean } };
}
export interface Decor {
  streets: Street[];
  water: Poly[];
  greens: Green[];
  trees: TreeRecord[];
  /** Where the trees come from, source by source. */
  forest: TreeData | null;
  /** Sources that did not answer. */
  missing: string[];
}

/** Height of the peg that stands for a tree of unknown size: too short to be read as a tree. */
export const PEG = 2;
const LEAST = 4;
/** A young tree under the crown of its neighbour, or planted since the flight, does not get the height measured there. */
const YOUNG_GIRTH = 60;

/** The height to draw: IGN's, unless a thin trunk noted much lower says that it measured something else. */
export function heightOf(t: Pick<TreeRecord, 'height' | 'girth'>, lidar: number | null): number | null {
  const said = t.height ? middle(t.height.value) || null : null;
  const other = !!lidar && !!said && !!t.girth && t.girth.value <= YOUNG_GIRTH && lidar > 1.8 * said;
  return lidar && !other ? lidar : said;
}

const within = ([x, y]: Pt) => Math.max(Math.abs(x), Math.abs(y)) < HALF - 1;

/** Mapped trees at the height IGN measured there, then the measured trees nobody mapped (courtyards, gardens). */
export function treesOf(mapped: TreeRecord[], survey: Survey | null, ground: Ground | null): Tree[] {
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
    // The city says that no tree stands there: a peg, and the survey is free to show one.
    if (t.doubtful) { out.push({ at: t.at, height: PEG, known: false, lidar: null, record: t, crown: null }); continue; }
    let h = 0;
    if (real) around(t.at, 2, (i) => { if (survey!.trees[i]) h = Math.max(h, high(i)); });
    const height = heightOf(t, h || null);
    const crown = crownOf(t, height ?? undefined);
    out.push({ at: t.at, height: height ?? PEG, known: !!height, lidar: h || null, record: t, crown });
    if (real) around(t.at, Math.max(5, crown?.radius ?? 0), (i) => { taken[i] = 1; });
  }
  if (!real) return out;
  // A tree is a summit. The edge of a crown wider than expected is not a second tree: around rue Sedaine
  // (Paris 11e) this rule keeps 189 of 445 such points; 171 of the 445 lay within 6 m of a mapped trunk.
  const summit = (i: number, h: number): boolean => {
    let top = true;
    around(centreOf(i), 1.5, (k) => { if (survey!.trees[k] && high(k) > h + 0.01) top = false; });
    return top;
  };
  const tops: [number, number][] = [];
  survey!.trees.forEach((v, i) => {
    if (!v || taken[i]) return;
    const h = high(i);
    if (h >= LEAST && summit(i, h)) tops.push([i, h]);
  });
  for (const [i, h] of tops.sort((a, b) => b[1] - a[1])) {
    const at = centreOf(i);
    if (taken[i] || !within(at)) continue;
    out.push({ at, height: h, known: true, lidar: h, record: null, crown: crownOf({ crown: null, height: null, girth: null, taxon: null, shape: 'rond' }, h) });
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
  // `meta`: the day each tree was last edited (merge.ts).
  const osm = overpass(greenQuery({ s, w, n, e }, 'node[natural=tree];').replace(/out geom;$/, 'out meta geom;'));
  const [plan, greens, forest] = await Promise.all([
    fetchStreetsAndWater(frame, box),
    osm.then((j) => readGreens(j, frame).greens).catch(() => null),
    loadTrees(frame, { s, w, n, e }, osm),
  ]);
  if (!greens) missing.push('parcs (OpenStreetMap)');
  missing.push(...forest.missing);
  return { streets: items(plan.streets, 'rues (IGN)'), water: items(plan.water, 'eau (IGN)'), greens: greens ?? [], trees: forest.trees, forest, missing };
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

export function decorNote(d: Decor, all: Tree[], surveyed: boolean): string {
  const trees = all.filter((t) => !t.planted);
  const doubt = trees.filter((t) => t.record?.doubtful).length;
  const blind = trees.filter((t) => !t.known).length - doubt;
  const alone = trees.filter((t) => !t.record).length;
  const listed = trees.length - alone - doubt;
  const from = sourcesOf(trees.flatMap((t) => t.record ?? []));
  return [
    `${d.streets.length || d.water.length ? 'Rues et eau : IGN BD TOPO. ' : ''}${d.greens.length ? 'Parcs : © contributeurs OpenStreetMap. ' : ''}${listed ? `${listed} arbres : ${from.join(' ; ')}${surveyed ? ' ; hauteurs relevées par le LiDAR HD de l’IGN' : ''}. ` : ''}`
      + `${alone ? `${alone} sommets de végétation vus par le LiDAR seul, pas forcément des arbres. ` : ''}${trees.length ? '' : 'Aucun arbre reçu. '}Houppier schématique selon le genre${blind ? ` ; ${blind} sans hauteur connue, marqués d’un piquet` : ''}${doubt ? ` ; ${doubt} emplacement${doubt > 1 ? 's' : ''} vide${doubt > 1 ? 's' : ''} selon la ville, à vérifier, piquet aussi` : ''}.`,
    d.missing.length ? `Non récupéré : ${d.missing.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}
