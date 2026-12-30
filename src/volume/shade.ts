/** Shadows in plan, between flat roofs and the ground: exact for blocks, whatever the hour. */

import { FillRule, intersectD, unionD, type PathsD } from 'clipper2-ts';
import { grounded, summitOf, topOf } from './blocks';
import { groundOf, ridgesOf } from './shaped';
import { asRoof, slopeSides } from './pitch-geo';
import { signedArea, type Pt } from './frame';
import type { Project } from './model';
import { groundAt, type Ground, type Site3D } from './site3d';
import { translate } from './shape';
import type { P3, Roof } from './lod2';

/** A block standing between two altitudes (m NGF). Outline counter-clockwise, courtyards clockwise. */
export interface Solid { rings: Pt[][]; base: number; top: number; own: boolean; box: [number, number, number, number]; roof?: Roof;
  /** Of the project: is there air, or another volume, under it? */
  aloft?: boolean;
  /** A drawn sloped roof: top of the walls, and what stands above them, for its exact shadow. */
  slope?: { eaves: number; sides: P3[][][] };
  /** A free shape: all its faces are in `slope`. `level`: where it is taken as flat, for the shade it receives. */
  free?: { level: number; edges: [P3, P3][] } }

/** Under this height (degrees) shadows run out of the drawing: none are drawn, and it is said. */
export const LOWEST = 4;

const boxOf = (r: Pt[]): Solid['box'] => {
  const [xs, ys] = [r.map((p) => p[0]), r.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const solid = (rings: Pt[][], base: number, top: number, own: boolean): Solid => ({ rings, base, top, own, box: boxOf(rings[0]) });

/** Buildings of unknown height have none here: they get no shadow. */
export function solidsOf(site: Site3D | null, showExisting: boolean): Solid[] {
  return (site?.neighbours ?? []).filter((n) => showExisting || !n.onParcel).map((n) => {
    const base = Number.isFinite(n.groundZ) ? n.groundZ : site!.ground ? groundAt(site!.ground, n.ring[0]) : 0;
    const s = solid([n.ring, ...n.holes], base, base + (n.height ?? 0), n.onParcel);
    return n.roof && n.roof.method !== 'bloc' ? { ...s, roof: n.roof } : s;
  });
}
export function projectSolids(p: Project): Solid[] {
  const on = p.blocks.some((b) => b.ground) ? grounded(p.blocks) : null;
  return p.blocks.map((b): Solid => ({ ...solid(groundOf(b), p.baseZ + b.from, p.baseZ + summitOf(b), true), aloft: on ? !on.has(b.id) : b.from > 0.5, ...(b.shape ? {
    slope: { eaves: p.baseZ + b.from, sides: slopeSides(b, p.baseZ) }, free: { level: p.baseZ + Math.min(topOf(b), summitOf(b)), edges: ridgesOf(b) },
  } : {}), ...(b.roof ? { roof: asRoof(b, p.baseZ), slope: { eaves: p.baseZ + topOf(b), sides: slopeSides(b, p.baseZ) } } : {}) })).sort((a, b) => a.top - b.top);
}

/** Horizontal run of a shadow for one metre of height; null when the sun is too low. */
export function runOf([x, y, z]: [number, number, number]): Pt | null {
  return z < Math.sin((LOWEST * Math.PI) / 180) ? null : [-x / z, -y / z];
}

/** Shadow of `s` on a flat surface at altitude `at`, as overlapping rings to be filled "nonzero". */
export function cast(s: Solid, run: Pt, at: number): Pt[][] {
  if (s.slope) {
    const { eaves, sides } = s.slope;
    return [...cast({ ...s, slope: undefined, top: eaves }, run, at), ...sides.flatMap((face) => {
      if (face[0].every((p) => p[2] <= at)) return [];
      const q = face.map((r) => r.map(([x, y, z]): Pt => [x + run[0] * Math.max(0, z - at), y + run[1] * Math.max(0, z - at)]));
      const size = signedArea(q[0]);
      return Math.abs(size) < 1e-3 ? [] : size > 0 ? q : q.map((r) => r.reverse());
    })];
  }
  const lo = Math.max(0, s.base - at);
  const hi = s.top - at;
  if (hi <= Math.max(lo, 0.05)) return [];
  const [ax, ay, bx, by] = [run[0] * lo, run[1] * lo, run[0] * hi, run[1] * hi];
  const near = s.rings.map((r) => translate(r, ax, ay));
  const sides = near.flatMap((r) => r.flatMap((a, i) => {
    const b = r[(i + 1) % r.length];
    const [dx, dy] = [bx - ax, by - ay];
    const q: Pt[] = [a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]];
    const size = signedArea(q);
    return Math.abs(size) < 1e-3 ? [] : [size > 0 ? q : q.reverse()];
  }));
  return [...near, ...s.rings.map((r) => translate(r, bx, by)), ...sides];
}

const to = (rs: Pt[][]): PathsD => rs.map((r) => r.map(([x, y]) => ({ x, y })));
const from = (ps: PathsD): Pt[][] => ps.map((p) => p.map(({ x, y }): Pt => [x, y]));

/** One solid's shadow on the ground, taken at the altitude where the shadow ends: right on an even slope, whichever way it falls. */
export function castOnGround(s: Solid, run: Pt, ground: Ground | null): Pt[][] {
  if (!ground) return cast(s, run, s.base);
  const r = s.rings[0];
  const own = r.reduce((z, p) => z + groundAt(ground, p), 0) / r.length;
  const c: Pt = [r.reduce((x, p) => x + p[0], 0) / r.length, r.reduce((y, p) => y + p[1], 0) / r.length];
  let at = own;
  for (let i = 0; i < 6; i++) at = (at + groundAt(ground, [c[0] + run[0] * Math.max(0, s.top - at), c[1] + run[1] * Math.max(0, s.top - at)])) / 2;
  // What stands on the ground shades from its own foot; a volume held up by another does not.
  return cast(s.base - own < 1.5 ? { ...s, base: Math.min(s.base, at) } : s, run, at);
}

/** Everything these solids shade on the ground. */
export const onGround = (solids: Solid[], run: Pt, ground: Ground | null): Pt[][] =>
  from(unionD(to(solids.flatMap((s) => castOnGround(s, run, ground))), FillRule.NonZero, 3));

/** What `casters` shade on the roof of `s`, taken level: at the eaves of a drawn slope. */
export function onRoof(s: Solid, casters: Solid[], run: Pt): Pt[][] {
  const level = s.free?.level ?? s.slope?.eaves ?? s.top;
  const paths = casters.flatMap((c) => {
    const h = c.top - level;
    if (c === s || h < 0.3) return [];
    const [dx, dy] = [run[0] * h, run[1] * h];
    const [a, b] = [c.box, s.box];
    if (a[0] + Math.min(0, dx) > b[2] || a[2] + Math.max(0, dx) < b[0] || a[1] + Math.min(0, dy) > b[3] || a[3] + Math.max(0, dy) < b[1]) return [];
    return cast(c, run, level);
  });
  return paths.length ? from(intersectD(to(paths), to(s.rings), FillRule.NonZero, 3)) : [];
}
