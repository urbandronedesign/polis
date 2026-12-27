/** The card model's base and trees in the 3D view. Kept out of the drawing tools: nothing here can be picked. */

import * as THREE from 'three';
import { groundAt, HALF, type Ground } from './site3d';
import { CARD, type Tree } from './maquette';
import { reliefLines } from './drawings';
import type { Project } from './model';
import { axes, onBoard, sliceSite, type Cut } from './section';
import type { Solid } from './shade';

/** Thickness of the board under the lowest point. */
const BOARD = 6;

/** Altitude of the underside of the board; 0 is its top when the ground is unknown. */
const bottomOf = (g: Ground | null): number => (g ? g.z.reduce((m, v) => Math.min(m, v), Infinity) : 0) - BOARD;

/** Contour lines lying on the ground. */
export function reliefMesh(ground: Ground, z0: number): THREE.LineSegments {
  const pos: number[] = [];
  const shade: number[] = [];
  const [heavy, light] = [new THREE.Color('#a5875a'), new THREE.Color('#d3c4a6')];
  for (const { z, pts, main } of reliefLines(ground).lines) {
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
export function capMeshes(cut: Cut, solids: Solid[], project: Project, ground: Ground | null, z0: number): THREE.Group {
  const group = new THREE.Group();
  const range = onBoard(cut);
  if (!range) return group;
  const { at } = axes(cut);
  const { earth, neighbours, own } = sliceSite(cut, range, solids, project, ground);
  const low = ground ? bottomOf(ground) : project.baseZ - BOARD;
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
  const foot = (t: number) => earth[Math.max(0, Math.min(earth.length - 1, Math.round(((t - range[0]) / (range[1] - range[0])) * (earth.length - 1))))][1];
  face(neighbours.map((b) => [b.from, b.to, Math.min(b.z0, foot(b.from), foot(b.to)), b.z1, b.z1]), '#4a4740', 1, 'voisins');
  face(own.map((b) => [b.from, b.to, b.z0, b.z1, b.z1]), '#dfe8f0', 0, 'projet');
  const lines: number[] = [];
  for (const b of own) {
    for (let i = 0; i <= b.levels; i++) { const z = b.z0 + ((b.z1 - b.z0) * i) / b.levels; lines.push(...p(b.from, z), ...p(b.to, z)); }
    lines.push(...p(b.from, b.z0), ...p(b.from, b.z1), ...p(b.to, b.z0), ...p(b.to, b.z1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const edges = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2f5170' }));
  edges.renderOrder = 1;
  group.add(edges);
  return group;
}

export const crownRadius = (height: number): number => Math.min(4.5, Math.max(1, height * 0.28));

export function treeMeshes(trees: Tree[], ground: Ground | null, z0: number): THREE.Group {
  const group = new THREE.Group();
  if (!trees.length) return group;
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: CARD.tree, flatShading: true }), trees.length);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 1, 6), new THREE.MeshLambertMaterial({ color: CARD.trunk }), trees.length);
  const m = new THREE.Matrix4();
  trees.forEach((t, i) => {
    const y = ground ? groundAt(ground, t.at) - z0 : 0;
    const r = crownRadius(t.height);
    const half = t.height * 0.36;
    crown.setMatrixAt(i, m.makeScale(r, half, r).setPosition(t.at[0], y + t.height - half, -t.at[1]));
    trunk.setMatrixAt(i, m.makeScale(1, t.height * 0.4, 1).setPosition(t.at[0], y + t.height * 0.2, -t.at[1]));
  });
  for (const o of [crown, trunk]) o.castShadow = o.receiveShadow = true;
  group.add(crown, trunk);
  return group;
}

/** The cut sides of the board, so the site reads as an object and not as a floating sheet. */
export function boardMesh(ground: Ground | null, z0: number): THREE.Mesh {
  const n = ground?.n ?? 2;
  const top = (c: number, r: number) => (ground ? ground.z[r * n + c] - z0 : 0);
  const at = (i: number) => -HALF + (2 * HALF * i) / (n - 1);
  const low = bottomOf(ground) - (ground ? z0 : 0);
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
