/** The faces of a sloped roof (pitch.ts) or of a free shape (shaped.ts): for the 3D views, the sun, the section and the DXF file. */

import * as THREE from 'three';
import { ringsOf, topOf, type Block } from './blocks';
import { ccw, signedArea, type Pt } from './frame';
import type { P3, Roof, RoofFace } from './lod2';
import { cap, floorLines, fromPositions, prism, quad } from './mesh3d';
import { lieOf, overEaves, type Lie, type Pitch } from './pitch';
import { subtract } from './shape';
import { facesIn, floorRings, shapeOf } from './shaped';
import { endsOf, normalOf, seenEdges, triangles as facets, type Solid } from './forme/solid';

type Sloped = Block & { roof: Pitch };
export const sloped = (b: Block): b is Sloped => !!b.roof;

const FAR = 20_000;
/** Where a wall crosses the ridge, between its two ends; null when it does not. */
function crossing(b: Sloped, l: Lie, a: Pt, c: Pt): Pt | null {
  if (b.roof.slopes !== 2) return null;
  const [sa, sc] = [a, c].map((p) => p[0] * l.d[0] + p[1] * l.d[1] - l.mid);
  const k = sa / (sa - sc);
  return sa * sc < 0 && k > 1e-6 && k < 1 - 1e-6 ? [a[0] + k * (c[0] - a[0]), a[1] + k * (c[1] - a[1])] : null;
}
/** One plane each: outline then courtyards, z in metres above the eaves, and the way the water runs. */
function planes(b: Sloped): { rings: P3[][]; down: Pt }[] {
  const l = lieOf(b.outline, b.roof);
  const { d } = l;
  const lift = (p: Pt): P3 => [p[0], p[1], overEaves(l, b.roof.slopes, p)];
  if (b.roof.slopes === 1) return [{ rings: ringsOf(b).map((r) => r.map(lift)), down: d }];
  const at = (s: number, t: number): Pt => [s * d[0] - t * d[1], s * d[1] + t * d[0]];
  /** Everything on one side of the ridge. */
  const side = (s: number) => ccw([at(l.mid, -FAR), at(s, -FAR), at(s, FAR), at(l.mid, FAR)]);
  // Cutting rounds the corners: back on those of the walls, or the volume would not be closed.
  const known = ringsOf(b).flatMap((r) => r.flatMap((a, i) => { const m = crossing(b, l, a, r[(i + 1) % r.length]); return m ? [a, m] : [a]; }));
  const back = (p: Pt): Pt => known.find((q) => Math.abs(q[0] - p[0]) < 0.002 && Math.abs(q[1] - p[1]) < 0.002) ?? p;
  const halves: [number, Pt][] = [[-FAR, d], [FAR, [-d[0], -d[1]]]];
  return halves.flatMap(([gone, down]) => subtract(ringsOf(b), [side(gone)]).map((p) => ({ rings: [p.outline, ...p.holes].map((r) => r.map((q) => lift(back(q)))), down })));
}
/**
 * The walls above the eaves, one upright polygon each: foot from a to b, then the top from b to a, by the ridge when it is
 * crossed. The foot is never cut in two: it is the top edge of the wall below, and the volume stays closed.
 */
function gables(b: Sloped): P3[][] {
  const l = lieOf(b.outline, b.roof);
  const h = (p: Pt) => overEaves(l, b.roof.slopes, p);
  return ringsOf(b).flatMap((r) => r.flatMap((a, i): P3[][] => {
    const c = r[(i + 1) % r.length];
    const m = crossing(b, l, a, c);
    const top = [c, ...(m ? [m] : []), a].map((p): P3 => [p[0], p[1], h(p)]).filter((p) => p[2] > 1e-4);
    return top.length ? [[[a[0], a[1], 0], [c[0], c[1], 0], ...top]] : [];
  }));
}
const flat = (r: P3[]): Pt[] => r.map(([x, y]): Pt => [x, y]);
function triangles(rings: P3[][]): P3[] {
  const all = rings.flat();
  const v2 = (r: P3[]) => r.map(([x, y]) => new THREE.Vector2(x, y));
  return THREE.ShapeUtils.triangulateShape(v2(rings[0]), rings.slice(1).map(v2)).flatMap((t) => {
    const c = t.map((k) => all[k]);
    return signedArea(flat(c)) < 0 ? [c[0], c[2], c[1]] : c;
  });
}
const covering = (b: Sloped): P3[] => planes(b).flatMap((p) => triangles(p.rings));
/** Roof and upper walls, as corners three by three, z above the eaves. */
const above = (b: Sloped): P3[] =>
  [...covering(b), ...gables(b).flatMap((g) => g.slice(2).flatMap((p, i) => [g[0], g[i + 1], p]))];
/** The view's axes: x east, y up, z south. */
const toView = (list: P3[], y: number): number[] => list.flatMap(([x, n, z]) => [x, y + z, -n]);

/** Every face of a free shape, corners three by three, z from ±0,00. */
const cornersOf = (s: Solid, keep: (f: number) => boolean = () => true): P3[] => s.f.flatMap((f, i) => (keep(i) ? facets(s.v, f).flatMap((t) => t.map((k) => s.v[k])) : []));

/** One volume, its lowest floor drawn at `y`. Walls first, two triangles each, as `faceOf` reads them; the underside last, when it is not on the ground (`under`). */
export function blockGeometry(b: Block, y: number, under: boolean): THREE.BufferGeometry {
  const free = shapeOf(b);
  if (free) return fromPositions(toView(cornersOf(free), y));
  const [z0, z1] = [y + b.from, y + topOf(b)];
  const rings = ringsOf(b);
  const g = !sloped(b) ? prism(b.outline, z0, z1, b.holes, under) : fromPositions([
    ...rings.flatMap((r) => r.flatMap((a, i) => quad(a, r[(i + 1) % r.length], z0, z1))),
    ...toView(above(b), z1), ...(under ? cap(rings, z0, true) : []),
  ]);
  // Read again when a face is picked: it must be the same answer.
  g.userData.under = under;
  return g;
}
/** One wall alone (`face`: bays.ts), with the very triangles of `blockGeometry`: painted over it, neither shows through. */
export function wallGeometry(b: Block, y: number, face: number): THREE.BufferGeometry {
  const s = shapeOf(b);
  if (s) return fromPositions(toView(cornersOf(s, (f) => f === face), y));
  const walls = ringsOf(b).flatMap((r) => r.map((a, i): [Pt, Pt] => [a, r[(i + 1) % r.length]]));
  return fromPositions(quad(...walls[face], y + b.from, y + topOf(b)));
}
/** Its roof alone, `off` metres above itself. */
export const roofGeometry = (b: Block, y: number, off = 0): THREE.BufferGeometry => {
  const s = shapeOf(b);
  if (s) return fromPositions(toView(cornersOf(s, (f) => normalOf(s.v, s.f[f][0])[2] > 0.05), y + off));
  return fromPositions(sloped(b) ? toView(covering(b), y + topOf(b) + off) : cap(ringsOf(b), y + topOf(b) + off));
};

/** Floors and edges, with the ridge and the slopes. */
export function blockLines(b: Block, y: number, m: THREE.Material): THREE.LineSegments {
  const s = shapeOf(b);
  if (s) {
    const floors = Array.from({ length: b.levels - 1 }, (_, k) => floorRings(b, k + 1).flatMap((r) => r.flatMap((a, i): P3[] => [a, r[(i + 1) % r.length]].map(([x, n]): P3 => [x, n, b.from + (k + 1) * b.floorH])))).flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(toView([...seenEdges(s).flatMap((k) => endsOf(k).map((i) => s.v[i])), ...floors], y), 3));
    return new THREE.LineSegments(g, m);
  }
  const lines = floorLines(ringsOf(b), y + b.from, b.levels, b.floorH, m);
  if (!sloped(b)) return lines;
  const old = lines.geometry.attributes.position.array;
  const top = planes(b).flatMap((p) => p.rings.flatMap((r) => r.flatMap((a, i) => [a, r[(i + 1) % r.length]])));
  const l = lieOf(b.outline, b.roof);
  const posts = ringsOf(b).flat().flatMap((p): P3[] => { const h = overEaves(l, b.roof.slopes, p); return h > 1e-4 ? [[p[0], p[1], 0], [p[0], p[1], h]] : []; });
  lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute([...old, ...toView([...top, ...posts], y + topOf(b))], 3));
  return lines;
}

/** The faces that lie on the ground are left out, and their walls go on down, when it has no underside. */
function freeView(b: Block, s: Solid, base: number, down: number, underside: boolean): number[] {
  const low = (f: number) => !underside && s.f[f].every((r) => r.every((i) => s.v[i][2] < b.from + 0.005)) && normalOf(s.v, s.f[f][0])[2] < 0;
  // Seen from below they turn the other way: from b to a, the wall under them looks outwards.
  const skirt = down ? s.f.flatMap((f, k) => (low(k) ? f.flatMap((r) => r.flatMap((i, n) => { const [p, q] = [s.v[r[(n + 1) % r.length]], s.v[i]]; return quad([p[0], p[1]], [q[0], q[1]], base + b.from - down, base + b.from); })) : [])) : [];
  return [...toView(cornersOf(s, (f) => !low(f)), base), ...skirt];
}

/** Closed: x east, y north, z = altitude, `base` being that of the lowest floor. `down`: how far its walls go under its own floor. */
export function pitchTriangles(b: Block, base: number, down = 0, underside = false): Float32Array<ArrayBuffer> {
  const [z0, z1] = [base + b.from - down, base + topOf(b)];
  const view = shapeOf(b) ? freeView(b, shapeOf(b)!, base, down, underside) : [
    ...ringsOf(b).flatMap((r) => r.flatMap((a, i) => quad(a, r[(i + 1) % r.length], z0, z1))),
    ...(sloped(b) ? toView(above(b), z1) : cap(ringsOf(b), z1)), ...(underside ? cap(ringsOf(b), z0, true) : []),
  ];
  const out = new Float32Array(view.length);
  for (let i = 0; i < view.length; i += 3) { out[i] = view[i]; out[i + 1] = -view[i + 2]; out[i + 2] = view[i + 1]; }
  return out;
}

/** In the form of the neighbours' measured roofs, for the drawings. Altitudes. */
export function asRoof(b: Block, baseZ: number): Roof | undefined {
  if (!sloped(b)) return undefined;
  const { rise, angle } = lieOf(b.outline, b.roof);
  const eaves = baseZ + topOf(b);
  const up = (r: P3[]) => r.map(([x, y, z]): P3 => [x, y, z + eaves]);
  const faces = planes(b).map(({ rings, down }): RoofFace => ({
    ring: up(rings[0]), ...(rings.length > 1 ? { holes: rings.slice(1).map(up) } : {}), slope: angle,
    azimuth: (450 - (Math.atan2(down[1], down[0]) * 180) / Math.PI) % 360, area: rings.reduce((s, r) => s + signedArea(flat(r)), 0) / Math.cos((angle * Math.PI) / 180),
  }));
  return {
    kind: b.roof.slopes === 1 ? 'monopente' : 'deux-pans', method: 'plans', note: '', faces, base: baseZ + b.from, gutter: eaves, ridge: eaves + rise,
    rmse: null, p90: null, coverage: 1, open: 0, material: null, source: 'dessin',
  };
}
/** What stands above the eaves, as polygons (outline, then courtyards) with altitudes: for shadows. */
export const slopeSides = (b: Block, baseZ: number): P3[][][] => (shapeOf(b)
  ? facesIn(shapeOf(b)!).map((f) => f.map((r) => r.map(([x, y, z]): P3 => [x, y, z + baseZ]))) : sloped(b)
  ? [...planes(b).map((p) => p.rings), ...gables(b).map((g) => [g])].map((f) => f.map((r) => r.map(([x, y, z]): P3 => [x, y, z + baseZ + topOf(b)]))) : []);
