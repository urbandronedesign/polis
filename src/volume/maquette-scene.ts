/** The card model's base and trees in the 3D view. Kept out of the drawing tools: nothing here can be picked. */

import * as THREE from 'three';
import type { Pt } from './frame';
import { groundAt, HALF as BOARD_HALF, type Ground } from './site3d';
import { CARD, type Tree } from './maquette';
import { reliefLines } from './drawings';
import type { Project } from './model';
import { axes, nearestOn, onBoard, sliceSite, type Cut } from './section';
import type { Finished } from './terrain/grade';
import type { Solid } from './shade';
import type { Shape } from '../data/trees';
import { colourOf, isBare, isUnsure, keyOf } from './tree-draw';

/** Thickness of the board under the lowest point. */
const BOARD = 6;

/** Altitude of the underside of the board; 0 is its top when the ground is unknown. */
const bottomOf = (g: Ground | null): number => (g ? g.z.reduce((m, v) => Math.min(m, v), Infinity) : 0) - BOARD;

/** The same once the earth is moved: a pit deeper than the board is thick takes it down. */
export const lowestOf = (g: Ground | null, finished: (Finished | null)[]): number =>
  finished.reduce((m, f) => (f ? f.f.reduce((a, v) => Math.min(a, v - 1), m) : m), bottomOf(g));

/** Contour lines lying on the ground. `only`: those of the parcel, which follow the building, or the others. */
export function reliefMesh(ground: Ground, z0: number, only?: { land: Pt[][]; keep: 'inside' | 'outside' }): THREE.LineSegments {
  const pos: number[] = [];
  const shade: number[] = [];
  const [heavy, light] = [new THREE.Color('#a5875a'), new THREE.Color('#d3c4a6')];
  for (const { z, pts, main } of reliefLines(ground, only).lines) {
    const c = main ? heavy : light;
    for (let i = 0; i + 1 < pts.length; i++) {
      pos.push(pts[i][0], z - z0 + 0.12, -pts[i][1], pts[i + 1][0], z - z0 + 0.12, -pts[i + 1][1]);
      shade.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
}

/** The faces a section opens: earth, neighbours, project with its floors. Unlit, as on a drawing. */
export function capMeshes(cut: Cut, solids: Solid[], project: Project, ground: Ground | null, z0: number, finished: Finished | null = null): THREE.Group {
  const group = new THREE.Group();
  const range = onBoard(cut);
  if (!range) return group;
  const { at } = axes(cut);
  const { earth, natural, neighbours, own } = sliceSite(cut, range, solids, project, ground, finished);
  // Dug deeper than the board is thick: the earth goes down with it.
  const low = Math.min(ground ? lowestOf(ground, [finished]) : project.baseZ - BOARD, ...(natural ? earth.map((q) => q[1] - 1) : []));
  const datum = z0;
  const p = (t: number, z: number): number[] => { const [x, y] = at(t); return [x, z - datum, -y]; };
  // They overlap below ground: earth behind, then neighbours, then the project.
  const face = (quads: [number, number, number, number, number][], color: THREE.ColorRepresentation, behind: number, name: string) => {
    if (!quads.length) return;
    // from, to, low, top at "from", top at "to"
    const pos = quads.flatMap(([a, b, z, za, zb]) => [...p(a, z), ...p(b, z), ...p(b, zb), ...p(a, z), ...p(b, zb), ...p(a, za)]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: behind, polygonOffsetUnits: 4 * behind }));
    m.name = name;
    group.add(m);
  };
  face(earth.slice(1).map(([t, z], i) => [earth[i][0], t, low, earth[i][1], z]), '#b3a78f', 2, 'terre');
  const foot = (t: number) => nearestOn(earth, t);
  face(neighbours.map((b) => [b.from, b.to, Math.min(b.z0, foot(b.from), foot(b.to)), b.za ?? b.z1, b.zb ?? b.z1]), '#4a4740', 1, 'voisins');
  face(own.flatMap(({ line, z0: z }) => (line ?? []).slice(1).map(([t, q], i): [number, number, number, number, number] => [line![i][0], t, z, line![i][1], q])), '#dfe8f0', 0, 'projet');
  for (const b of own) if (!b.line) {
    const g = new THREE.BufferGeometry();
    const [ring, ...holes] = [b.ring, ...(b.holes ?? [])].map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = [b.ring, ...(b.holes ?? [])].flat();
    g.setAttribute('position', new THREE.Float32BufferAttribute(THREE.ShapeUtils.triangulateShape(ring, holes).flat().flatMap((i) => p(...all[i])), 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#dfe8f0', side: THREE.DoubleSide }));
    m.name = 'projet';
    group.add(m);
  }
  const lines: number[] = [];
  for (const b of own) {
    for (const [t0, t1, z] of b.floors) lines.push(...p(t0, z), ...p(t1, z));
    for (const r of [b.ring, ...(b.holes ?? [])]) r.forEach((q, i) => lines.push(...p(...q), ...p(...r[(i + 1) % r.length])));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const edges = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2f5170' }));
  edges.renderOrder = 1;
  group.add(edges);
  if (natural) {
    // The ground as it was, dashed, over what is built.
    const was = new THREE.BufferGeometry().setFromPoints(natural.map(([t, z]) => new THREE.Vector3(...p(t, z))));
    const dashes = new THREE.Line(was, new THREE.LineDashedMaterial({ color: '#1c1b16', dashSize: 0.9, gapSize: 0.6 }));
    dashes.computeLineDistances();
    dashes.renderOrder = 2;
    group.add(dashes);
  }
  return group;
}

/** Outline of a crown seen from the side, from bottom to top: [radius, height], both from 0 to 1. Schematic, by genus. */
const PROFILES: Record<Shape, { foot: number; turn: [number, number][] | null }> = {
  rond: { foot: 0.28, turn: null },
  colonne: { foot: 0.12, turn: [[0, 0], [0.75, 0.1], [1, 0.35], [0.9, 0.7], [0.45, 0.93], [0, 1]] },
  cone: { foot: 0.14, turn: [[0, 0], [1, 0.02], [0.62, 0.42], [0.28, 0.76], [0, 1]] },
  pleureur: { foot: 0.12, turn: [[0.62, 0.25], [1, 0], [0.98, 0.45], [0.72, 0.82], [0, 1]] },
  boule: { foot: 0.4, turn: null },
  parasol: { foot: 0.62, turn: [[0, 0], [0.7, 0.25], [1, 0.5], [0.75, 0.82], [0, 1]] },
  tabulaire: { foot: 0.2, turn: [[0.55, 0], [1, 0.32], [0.8, 0.4], [0.95, 0.66], [0.62, 0.72], [0.7, 0.92], [0, 1]] },
  palmier: { foot: 0.78, turn: [[0.1, 0.3], [0.75, 0], [1, 0.35], [0.55, 0.85], [0, 1]] },
};
const shapeOf = (t: Tree): Shape => t.record?.shape ?? 'rond';
/** What stands in for a tree's outline when others must be cleared out of its way. */
export const reachOf = (t: Tree): number => t.crown?.radius ?? 0.3;

export interface Woods {
  /** Crowns in the colour of their group of species. Off, all are card green: a model has no categories. */
  essences: boolean;
  /** Species pointed at in the list; the others fade. */
  pick: string | null;
  /** Leaves are down: deciduous trees keep their trunk and branches. */
  winter: boolean;
  /** One colour for every crown: the student's own trees (plant-geo.ts). */
  tint?: string;
}

/** Bare branches in a crown of radius 1 and height 1: the same for all, turned from tree to tree. */
const BRANCHES: [number, number, number][][] = Array.from({ length: 9 }, (_, i) => {
  const turn = i * 2.4;
  const up = 0.35 + 0.62 * ((i * 0.618) % 1);
  const out = Math.sqrt(Math.max(0.05, 1 - (2 * up - 1) ** 2)) * 0.95;
  const at = (k: number, r: number, h: number): [number, number, number] => [r * Math.cos(turn + k), h, r * Math.sin(turn + k)];
  const elbow = at(0, out * 0.5, up * 0.62);
  return [[0, up * 0.25, 0], elbow, elbow, at(0.25, out, up), elbow, at(-0.45, out * 0.85, Math.min(1, up + 0.08)), elbow, at(0.9, out * 0.6, up * 0.8)];
});

/** Every crown can be pointed at: `userData.trees` gives the tree of each instance. */
export function treeMeshes(trees: Tree[], ground: Ground | null, z0: number, look: Woods): THREE.Group {
  const group = new THREE.Group();
  if (!trees.length) return group;
  const m = new THREE.Matrix4();
  const foot = (t: Tree) => (ground ? groundAt(ground, t.at) - z0 : 0);
  const bare = (t: Tree) => isBare(t, look.winter);
  const dim = (t: Tree) => !!look.pick && keyOf(t) !== look.pick;
  const kinds = new Map<string, Tree[]>();
  for (const t of trees) {
    if (!t.crown) continue;
    const k = [shapeOf(t), bare(t) ? 'nu' : dim(t) ? 'pale' : isUnsure(t, look.winter) ? 'doute' : look.essences && t.crown.basis === 'estimated' ? 'estime' : 'plein'].join();
    kinds.set(k, [...(kinds.get(k) ?? []), t]);
  }
  for (const [k, list] of kinds) {
    const [shape, state] = k.split(',') as [Shape, string];
    const { foot: from, turn } = PROFILES[shape];
    const geo = turn ? new THREE.LatheGeometry(turn.map(([r, h]) => new THREE.Vector2(r, h * 2 - 1)), 9) : new THREE.IcosahedronGeometry(1, 1);
    const opacity = state === 'pale' ? 0.25 : state === 'doute' ? 0.4 : state === 'estime' ? 0.45 : 1;
    // A bare crown is there to be pointed at only: it paints nothing.
    const mat = state === 'nu' ? new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, side: turn ? THREE.DoubleSide : THREE.FrontSide, transparent: opacity < 1, opacity });
    const crown = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => {
      const [r, low] = [t.crown!.radius, t.height * from];
      const half = (t.height - low) / 2;
      crown.setMatrixAt(i, m.makeScale(r, half, r).setPosition(t.at[0], foot(t) + low + half, -t.at[1]));
      if (state !== 'nu') crown.setColorAt(i, new THREE.Color(look.tint ?? (look.essences ? colourOf(t) : CARD.tree)));
    });
    crown.castShadow = state !== 'nu' && state !== 'doute';
    crown.receiveShadow = state !== 'nu';
    crown.userData.trees = list;
    group.add(crown);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 1, 6), new THREE.MeshLambertMaterial({ color: CARD.trunk }), trees.length);
  const lines: number[] = [];
  const guessed: number[] = []; // branches that only cast a shadow
  trees.forEach((t, i) => {
    const high = !t.crown ? t.height : t.height * (shapeOf(t) === 'palmier' ? 0.85 : bare(t) ? 0.55 : 0.4);
    trunk.setMatrixAt(i, m.makeScale(1, high, 1).setPosition(t.at[0], foot(t) + high / 2, -t.at[1]));
    const unsure = isUnsure(t, look.winter);
    if (!t.crown || !(bare(t) || unsure) || dim(t)) return;
    const into = unsure ? guessed : lines;
    const [r, low, turn] = [t.crown.radius, foot(t) + t.height * 0.25, i * 1.7];
    for (const b of BRANCHES) for (const [x, y, z] of b) into.push(t.at[0] + r * (x * Math.cos(turn) - z * Math.sin(turn)), low + y * t.height * 0.75, -t.at[1] + r * (x * Math.sin(turn) + z * Math.cos(turn)));
  });
  trunk.castShadow = trunk.receiveShadow = true;
  trunk.userData.trees = trees;
  group.add(trunk);
  for (const [at, seen] of [[lines, true], [guessed, false]] as const) {
    if (!at.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    const twigs = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: CARD.trunk, colorWrite: seen, depthWrite: seen }));
    twigs.castShadow = true;
    group.add(twigs);
  }
  return group;
}

/** The cut sides of the board, so the site reads as an object and not as a floating sheet. */
export function boardMesh(ground: Ground | null, z0: number, under = bottomOf(ground)): THREE.Mesh {
  const n = ground?.n ?? 2;
  const HALF = ground?.half ?? BOARD_HALF;
  const top = (c: number, r: number) => (ground ? ground.z[r * n + c] - z0 : 0);
  const at = (i: number) => -HALF + (2 * HALF * i) / (n - 1);
  const low = under - (ground ? z0 : 0);
  const pos: number[] = [];
  const side = (p: (i: number) => [number, number, number]) => {
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [p(i), p(i + 1)];
      pos.push(a[0], low, a[2], b[0], low, b[2], ...b, a[0], low, a[2], ...b, ...a);
    }
  };
  side((i) => [at(i), top(i, n - 1), HALF]);
  side((i) => [HALF, top(n - 1, n - 1 - i), -at(i)]);
  side((i) => [-at(i), top(n - 1 - i, 0), -HALF]);
  side((i) => [-HALF, top(0, i), at(i)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: CARD.side }));
}

export function dropGroup(g: THREE.Group): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
  g.clear();
}
