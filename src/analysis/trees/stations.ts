/** From what the workshop shows to the points one looks from and the crowns one looks for. Pure. */

import { neighbourTriangles } from '../../simulation/shapes';
import { floorsOf } from '../../volume/blocks';
import { signedArea, type Pt } from '../../volume/frame';
import type { Tree } from '../../volume/maquette';
import { inside } from '../../volume/shape';
import { groundAt, type Ground } from '../../volume/site3d';
import { slices, topOf } from '../facades/cells';
import type { SiteState } from '../facades/site';
import type { Band } from '../facades/world';
import type { Eye, Station, Target } from './seen';

/** Eye over the floor, and the gap between two points of a façade (m). */
export const TALL = 1.6;
export const GAP = 4;
/** Points of one floor at most; beyond, they are thinned evenly. */
const MOST = 40;
/** Off the wall (m), as in views/. */
const OFF = 0.1;

/** Trees that can be looked for: a size is known. The same rule as the shade (facades/site.ts). */
export const sized = (trees: Tree[]): Tree[] => trees.filter((t) => t.crown && t.known);

/** In the order of `sized`. */
export function targetsOf(woods: Tree[], n: SiteState, parcel: Pt[]): Target[] {
  const under = [...n.blocks.map((b) => b.outline), ...n.models.map((m) => m.rings[0])];
  return woods.map((t) => {
    const half = t.height * 0.36;
    const over = (g: Ground | null | undefined): Target['c'] => [t.at[0], t.at[1], (g ? groundAt(g, t.at) : n.baseZ) + t.height - half];
    return { at: t.at, c: over(n.site?.ground), ...(n.finished ? { later: over(n.finished) } : {}), r: t.crown!.radius, half, gone: inside(t.at, parcel) && under.some((r) => inside(t.at, r)) };
  });
}

/** Points along a ring, looking away from the building. `hole`: a courtyard. */
function along(ring: Pt[], hole: boolean, z: number): Eye[] {
  // The building is on the left of an outline drawn counter-clockwise, and of a courtyard drawn clockwise.
  const way = signedArea(ring) > 0 !== hole ? 1 : -1;
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1) return [];
    const n: [number, number] = [(way * (b[1] - a[1])) / l, (-way * (b[0] - a[0])) / l];
    const k = Math.max(1, Math.round(l / GAP));
    return Array.from({ length: k }, (_, j): Eye => { const t = (j + 0.5) / k; return { at: [a[0] + (b[0] - a[0]) * t + n[0] * OFF, a[1] + (b[1] - a[1]) * t + n[1] * OFF, z + TALL], n, own: true }; });
  });
}
const thin = (l: Eye[]): Eye[] => (l.length <= MOST ? l : Array.from({ length: MOST }, (_, i) => l[Math.floor((i * l.length) / MOST)]));

/** Every floor of the project, all its façades together, lowest first. */
export function floorStations(n: SiteState): Station[] {
  const by = new Map<number, { name: string; eyes: Eye[] }>();
  const put = (z: number, name: string, eyes: Eye[]) => { const f = by.get(z) ?? { name, eyes: [] }; f.eyes.push(...eyes); by.set(z, f); };
  const named = new Map(floorsOf(n.blocks).map((f) => [f.z, f.name]));
  for (const b of n.blocks) for (let k = 0; k < b.levels; k++) {
    const z = Math.round((b.from + k * b.floorH) * 100) / 100;
    const name = named.get(z) ?? `+${z.toLocaleString('fr-FR')} m`;
    put(z, name, along(b.outline, false, n.baseZ + z));
    for (const h of b.holes) put(z, name, along(h, true, n.baseZ + z));
  }
  for (const m of n.models) for (const s of slices(m.base, m.top)) {
    const z = Math.round((s.z0 - n.baseZ) * 100) / 100;
    m.rings.forEach((r, i) => put(z, `Modèle importé, ${s.name}`, along(r, i > 0, s.z0)));
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([, f]) => ({ name: f.name, eyes: thin(f.eyes) }));
}

/** One place of a façade, on each floor. */
export interface Place { who: 'projet' | 'voisin'; at: Pt; n: [number, number]; bands: Band[] }
export const placeStations = (p: Place): Station[] => p.bands.map((b) => ({ name: b.name, eyes: [{ at: [p.at[0] + OFF * p.n[0], p.at[1] + OFF * p.n[1], b.z0 + TALL], n: p.n, own: p.who === 'projet' }] }));

/** Slices of 3 m of the neighbour touched: nobody knows its floors. Null when it is not found. */
export function neighbourBands(n: SiteState, at: [number, number, number], normal: [number, number]): Band[] | null {
  const p: Pt = [at[0] - 0.3 * normal[0], at[1] - 0.3 * normal[1]];
  for (const b of n.site?.neighbours ?? []) {
    if (!inside(p, b.ring) || b.holes.some((h) => inside(p, h))) continue;
    const tri = neighbourTriangles(b);
    if (!tri || topOf(tri) < at[2] - 0.5) continue;
    return slices(b.roof && b.roof.method !== 'bloc' ? b.roof.base : b.groundZ, topOf(tri));
  }
  return null;
}
