/** One imported model in the workshop's 3D scene (x east, y up, z south, metres; y = 0 is `stage.datum()`). */

import * as THREE from 'three';
import type { Pt } from '../volume/frame';
import { CARD } from '../volume/maquette';
import type { Solid } from '../volume/shade';
import type { Ground } from '../volume/site3d';
import { boxOf, type Baked, type Box } from './bake';
import { outlineOf, type Outline, type Shape } from './outline';
import { lowestGround, toSite, type Placement } from './placement';
import type { UpAxis } from './raw';

/** Above, edge lines cost more than they show. */
const MAX_EDGES = 150_000;

/** What the heights of a model depend on. */
export interface Levels { datum: number; baseZ: number; ground: Ground | null }

/** Where a face is cut: [metres along the line, altitude NGF] twice. */
export type CutSegment = [[number, number], [number, number]];

export interface ImportedModel {
  readonly id: string;
  readonly name: string;
  readonly group: THREE.Group;
  readonly triangles: number;
  placement(): Placement;
  /** Altitude NGF of its lowest and highest points. */
  base(): number;
  top(): number;
  /** Outline seen from above, in the workshop's metres, outer rings counter-clockwise, courtyards clockwise. */
  footprint(): Shape[];
  /** False: the footprint is only the convex hull (see outline.ts). */
  exact(): boolean;
  /** Stacked blocks for shadows in plan (volume/shade.ts) and the sun-hours map: a sloped roof becomes steps. */
  solids(): Solid[];
  /** Cut by the vertical plane through `o` along the unit vector `u`, like `crossings` in volume/drawings.ts. */
  slice(o: Pt, u: Pt): CutSegment[];
}

export function createModel(id: string, name: string, baked: Baked, first: Placement, levels: () => Levels) {
  let p = first;
  const boxes = new Map<UpAxis, Box>();
  const box = () => {
    if (!boxes.has(p.axis)) boxes.set(p.axis, boxOf(baked, p.axis));
    return boxes.get(p.axis)!;
  };
  let outline: { key: string; value: Outline } | null = null;
  /** Worked out once for a size: moving and turning only carry it along. */
  const shape = (): Outline => {
    const key = `${p.axis}|${p.unit * p.scale}`;
    if (outline?.key !== key) outline = { key, value: outlineOf(baked, p.axis, p.unit * p.scale, box()) };
    return outline.value;
  };
  const place = (s: Shape): Shape => {
    const f = toSite(p);
    return { ring: s.ring.map(f), holes: s.holes.map((h) => h.map(f)) };
  };

  const group = new THREE.Group();
  group.name = `import:${name}`;
  const inner = new THREE.Group();
  inner.matrixAutoUpdate = false;
  group.add(inner);
  const edges = new THREE.LineBasicMaterial({ color: CARD.edge });
  const meshes = baked.batches.map((b) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
    if (b.uv) g.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2));
    g.setIndex(new THREE.BufferAttribute(b.index, 1));
    // Both faces: in student files many are turned inside out.
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, transparent: b.opacity < 1, opacity: b.opacity });
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = b.opacity > 0.5;
    mesh.receiveShadow = true;
    inner.add(mesh);
    if (baked.triangles <= MAX_EDGES) inner.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), edges));
    return mesh;
  });

  function base(): number {
    const { ground, baseZ, datum } = levels();
    if (p.from === 'ngf') return p.up;
    if (p.from === 'projet') return baseZ + p.up;
    const rings = shape().shapes.map((s) => s.ring.map(toSite(p)));
    return p.up + (ground && rings.length ? Math.min(...rings.map((r) => lowestGround(ground, r))) : datum);
  }

  let paint: boolean | null = null;
  function update(next: Placement = p): void {
    p = next;
    if (paint !== p.card) {
      paint = p.card;
      meshes.forEach((m, i) => {
        const b = baked.batches[i];
        m.material.map = p.card ? null : b.map;
        m.material.color.set(p.card ? CARD.block : b.colour);
        m.material.needsUpdate = true;
      });
    }
    const { min, max } = box();
    const s = p.unit * p.scale;
    group.visible = p.visible;
    group.position.set(p.at[0], base() - levels().datum, -p.at[1]);
    group.rotation.y = (p.turn * Math.PI) / 180;
    group.scale.setScalar(s);
    const [x, y, z] = baked.shift;
    // Upright first, then the middle of the foot at the group's origin. In 64 bits, so Lambert-93 loses nothing.
    const [sx, sy, sz] = p.axis === 'y' ? [x, y, z] : [x, z, -y];
    const [tx, ty, tz] = [sx - (min[0] + max[0]) / 2, sy - min[1], sz - (min[2] + max[2]) / 2];
    if (p.axis === 'y') inner.matrix.makeTranslation(tx, ty, tz);
    else inner.matrix.set(1, 0, 0, tx, 0, 0, 1, ty, 0, -1, 0, tz, 0, 0, 0, 1);
    group.updateMatrixWorld(true);
  }
  update();

  const own: ImportedModel = {
    id, name, group,
    triangles: baked.triangles,
    placement: () => p,
    base,
    top: () => base() + (box().max[1] - box().min[1]) * p.unit * p.scale,
    footprint: () => shape().shapes.map(place),
    exact: () => shape().exact,
    solids() {
      const z = base();
      return shape().layers.flatMap(({ from, to, shapes }) => shapes.map((s): Solid => {
        const { ring, holes } = place(s);
        const [xs, ys] = [ring.map((q) => q[0]), ring.map((q) => q[1])];
        return { rings: [ring, ...holes], base: z + from, top: z + to, own: true, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
      }));
    },
    slice(o, u) {
      const out: CutSegment[] = [];
      const m = new THREE.Matrix4().multiplyMatrices(group.matrixWorld, inner.matrix).elements;
      const { datum } = levels();
      // Workshop's x = m·x, y = −m·z. Written as three planes over the corners as stored.
      const plane = (a: number, b: number, c: number, d: number) => [a * m[0] + b * m[1] + c * m[2], a * m[4] + b * m[5] + c * m[6], a * m[8] + b * m[9] + c * m[10], a * m[12] + b * m[13] + c * m[14] + d];
      const side = plane(-u[1], 0, -u[0], o[0] * u[1] - o[1] * u[0]);
      const along = plane(u[0], 0, -u[1], -(o[0] * u[0] + o[1] * u[1]));
      const height = plane(0, 1, 0, datum);
      for (const { position: v, index } of baked.batches) {
        const of = (f: number[], i: number) => f[0] * v[3 * i] + f[1] * v[3 * i + 1] + f[2] * v[3 * i + 2] + f[3];
        const sides = new Float64Array(v.length / 3);
        for (let i = 0; i < sides.length; i++) sides[i] = of(side, i);
        for (let t = 0; t < index.length; t += 3) {
          const cut: [number, number][] = [];
          for (let k = 0; k < 3; k++) {
            const [a, b] = [index[t + k], index[t + ((k + 1) % 3)]];
            const [sa, sb] = [sides[a], sides[b]];
            // A face lying in the plane is left to its neighbours, which give its edges.
            if (sa >= 0 === sb >= 0) continue;
            const w = sa / (sa - sb);
            cut.push([of(along, a) * (1 - w) + of(along, b) * w, of(height, a) * (1 - w) + of(height, b) * w]);
          }
          if (cut.length === 2 && Math.hypot(cut[0][0] - cut[1][0], cut[0][1] - cut[1][1]) > 1e-6) out.push([cut[0], cut[1]]);
        }
      }
      return out;
    },
  };

  return {
    model: own,
    update,
    /** Length (west to east), width (south to north) and height in metres, before turning. */
    size: (): [number, number, number] => {
      const { min, max } = box();
      const s = p.unit * p.scale;
      return [(max[0] - min[0]) * s, (max[2] - min[2]) * s, (max[1] - min[1]) * s];
    },
    box,
    dispose(): void {
      group.removeFromParent();
      group.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
      for (const m of meshes) m.material.dispose();
      edges.dispose();
      for (const t of new Set(baked.batches.map((b) => b.map))) {
        t?.dispose();
        (t?.image as Partial<ImageBitmap> | undefined)?.close?.();
      }
    },
  };
}
export type Placed = ReturnType<typeof createModel>;
