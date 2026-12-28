/** Which buildings a theme draws, and their faces. Same shapes as the workshop's own (scene3d.ts), so that a colour lies exactly on them. */

import { clipRing } from '../context/geo';
import type { MapBuilding } from '../context/data';
import type { Pt } from '../volume/frame';
import { roofMesh, type Roof } from '../volume/lod2';
import { prism } from '../volume/mesh3d';
import { groundAt, HALF, type Ground, type Neighbour } from '../volume/site3d';

export interface Block {
  ring: Pt[];
  holes: Pt[][];
  /** Altitude of its foot. */
  base: number;
  height: number | null;
  roof: Roof | null;
  /** What IGN says of it; null when the two answers of IGN do not match. */
  of: MapBuilding | null;
  /** The workshop draws it already: only its colour is wanted. */
  drawn: boolean;
}

const over = (r: Pt[], half: number) => r.some((p) => Math.abs(p[0]) > half || Math.abs(p[1]) > half);
const squareOf = (h: number) => ({ x0: -h, y0: -h, x1: h, y1: h });
/** Two records of one building have the same corners: the first is enough to tell its parts apart. */
const same = (a: Pt[], b: Pt[]) => Math.hypot(a[0][0] - b[0][0], a[0][1] - b[0][1]) < 0.5;

export interface Around {
  neighbours: Neighbour[];
  /** Taken away by the person, or hidden behind a scan. */
  shown(n: Neighbour): boolean;
  /** The card model stops at the edge of its board. */
  card: boolean;
}

/** `far`: ground of the wide view; null keeps to the workshop's own square. */
export function blocksOf(a: Around, all: MapBuilding[], far: Ground | null): Block[] {
  const by = new Map(all.flatMap((b) => (b.id ? [[b.id, b] as const] : [])));
  const out: Block[] = [];
  const done = new Map<string, Neighbour[]>();
  for (const n of a.neighbours) {
    if (n.id) done.set(n.id, [...(done.get(n.id) ?? []), n]);
    if (!a.shown(n)) continue;
    const cut = a.card && over(n.ring, HALF);
    // The wide view draws the whole of a building that the board cuts.
    if (cut && far && !over(n.ring, 2 * HALF)) {
      out.push({ ring: n.ring, holes: n.holes, base: footOf(n, far), height: n.height, roof: null, of: by.get(n.id ?? '') ?? null, drawn: false });
      continue;
    }
    const box = squareOf(HALF);
    const ring = cut ? clipRing(n.ring, box) : n.ring;
    if (ring.length < 3) continue;
    out.push({
      ring, holes: cut ? n.holes.map((h) => clipRing(h, box)).filter((h) => h.length > 2) : n.holes, base: n.groundZ, height: n.height,
      roof: n.roof && n.roof.method !== 'bloc' && !cut ? n.roof : null, of: by.get(n.id ?? '') ?? null, drawn: true,
    });
  }
  if (!far) return out;
  const box = squareOf(far.half);
  for (const b of all) for (const p of b.polys) {
    if (b.id && done.get(b.id)?.some((n) => same(n.ring, p.ring))) continue;
    const cut = over(p.ring, far.half);
    const ring = cut ? clipRing(p.ring, box) : p.ring;
    if (ring.length < 3) continue;
    // Its lowest corner, as IGN's own foot of a building.
    const base = Math.min(...ring.map((q) => groundAt(far, q)));
    out.push({ ring, holes: cut ? p.holes.map((h) => clipRing(h, box)).filter((h) => h.length > 2) : p.holes, base, height: b.height, roof: null, of: b, drawn: false });
  }
  return out;
}
const footOf = (n: Neighbour, far: Ground): number => (Number.isFinite(n.groundZ) ? n.groundZ : groundAt(far, n.ring[0]));

/** Triangles and visible edges, as plain numbers; `z0`: altitude drawn at y = 0. */
export function facesOf(b: Block, z0: number): { faces: ArrayLike<number>[]; edges: ArrayLike<number> } {
  if (b.roof) {
    const m = roofMesh([b.roof], z0);
    return { faces: [m.roof, m.walls], edges: m.edges };
  }
  const base = Number.isFinite(b.base) ? b.base - z0 : 0;
  const top = base + (b.height ?? 0.2);
  const g = prism(b.ring, base - 1, top, b.holes);
  const faces = [g.attributes.position.array as Float32Array];
  g.dispose();
  const edges: number[] = [];
  for (const r of [b.ring, ...b.holes]) {
    r.forEach((p, i) => {
      const [q, o] = [r[(i + 1) % r.length], r[(i + r.length - 1) % r.length]];
      edges.push(p[0], top, -p[1], q[0], top, -q[1]);
      const [ax, ay, bx, by] = [p[0] - o[0], p[1] - o[1], q[0] - p[0], q[1] - p[1]];
      const turn = Math.abs(ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
      if (turn > 0.5) edges.push(p[0], base - 1, -p[1], p[0], top, -p[1]);
    });
  }
  return { faces, edges };
}
