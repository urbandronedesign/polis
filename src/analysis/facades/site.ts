/** From what the workshop shows to what the calculations take. The page's side; pure apart from the options it reads. */

import type { AnalysisOptions } from '../contract';
import { neighbourTriangles, prismTriangles, projectSolidsOf, type SimTree } from '../../simulation/shapes';
import { floorsOf } from '../../volume/blocks';
import type { Tree } from '../../volume/maquette';
import { riseOf } from '../../volume/pitch';
import type { Roof } from '../../volume/lod2';
import type { Pt } from '../../volume/frame';
import { inside } from '../../volume/shape';
import { groundAt, type Ground, type Neighbour } from '../../volume/site3d';
import { slices, topOf } from './cells';
import type { Around, Band, Drawn, Solid } from './world';

export interface Trees { trees: Tree[]; missing: string[] }
/** The contract, and two things the workshop already has for « Soleil et climat ». Both may be left out: the page then says so. */
export type Options = AnalysisOptions & {
  trees?(): Promise<Trees>;
  /** What the map on screen counts, so that the view shows the same. */
  onState?(state: 'avec' | 'actuel'): void;
};
export type SiteState = ReturnType<Options['now']>;

/** Walls and roofs read this near to the parcel (m): the ground maps stop at 20 m, a winter shadow goes much farther. */
export const WITHIN = 50;

/** Distance from a building to the parcel; 0 when they touch or overlap. */
export function away(ring: Pt[], parcel: Pt[]): number {
  if (ring.some((p) => inside(p, parcel)) || parcel.some((p) => inside(p, ring))) return 0;
  let best = Infinity;
  const near = (from: Pt[], to: Pt[]) => from.forEach((p) => to.forEach((a, i) => {
    const c = to[(i + 1) % to.length];
    const [dx, dy] = [c[0] - a[0], c[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }));
  near(ring, parcel);
  near(parcel, ring);
  return best;
}

/** A roof whose light can be told: planes found in the heights, three quarters of it within 50 cm of them, and no doubt noted (lod2.ts). */
export const sureRoof = (r: Roof | null | undefined): boolean => !!r && r.method === 'plans' && r.coverage >= 0.75 && !/approchée/.test(r.note);

const footOf = (b: Neighbour): number => (b.roof && b.roof.method !== 'bloc' ? b.roof.base : b.groundZ);

export function treesFor(o: Options, got: Trees | null): SimTree[] {
  const { site, baseZ } = o.now();
  // A tree of unknown size casts no shade, as it is drawn without a crown.
  return (got?.trees ?? []).flatMap((t) => (t.crown && t.known ? [{
    at: t.at, z: site?.ground ? groundAt(site.ground, t.at) : baseZ, height: t.height, radius: t.crown.radius, evergreen: t.record?.cycle?.value === 'persistant', ...(t.planted ? { planted: true as const } : {}),
  }] : []));
}

/** `everywhere`: walls of all the loaded buildings, for the views. */
export function aroundOf(o: Options, n: SiteState, trees: SimTree[], everywhere = false): Around {
  const [lon, lat] = o.frame.toLonLat([0, 0]);
  const [solids, existing]: Solid[][] = [[], []];
  for (const b of n.site!.neighbours) {
    const tri = neighbourTriangles(b);
    if (!tri) continue;
    const close = everywhere || away(b.ring, o.parcel) <= WITHIN;
    (b.onParcel ? existing : solids).push({ tri, who: b.onParcel ? 'parcelle' : 'voisin', walls: close, roof: close && (everywhere || sureRoof(b.roof)), bands: close ? slices(footOf(b), topOf(tri)) : [] });
  }
  return { lon, lat, parcel: o.parcel, solids, existing, stands: n.showExisting, ground: n.site!.ground, flatZ: n.baseZ, trees: trees.filter((t) => !t.planted && !inside(t.at, o.parcel)) };
}

export function drawnOf(o: Options, n: SiteState, trees: SimTree[]): Drawn {
  const named = new Map(floorsOf(n.blocks).map((f) => [f.z, f.plain]));
  const drawn = projectSolidsOf(n.blocks, n.baseZ).map((s, i): Solid => {
    const b = n.blocks[i];
    const bands = Array.from({ length: b.levels }, (_, k): Band => {
      const z = Math.round((b.from + k * b.floorH) * 100) / 100;
      return { z0: n.baseZ + b.from + k * b.floorH, z1: n.baseZ + b.from + (k + 1) * b.floorH, name: named.get(z) ?? `+${z.toLocaleString('fr-FR')} m` };
    });
    // Gables, and the high side of a single slope: walls too, above the last floor.
    const [eaves, rise] = [n.baseZ + b.from + b.levels * b.floorH, riseOf(b)];
    if (rise > 0.1) bands.push({ z0: eaves, z1: eaves + rise, name: 'sous le toit' });
    return { tri: s.tri, who: 'projet', walls: true, roof: true, bands };
  });
  const models = n.models.map((m): Solid => ({ tri: prismTriangles(m.rings, m.base, m.top, true), who: 'projet', walls: true, roof: true, bands: slices(m.base, m.top) }));
  const treesBefore = trees.filter((t) => !t.planted && inside(t.at, o.parcel));
  const under = [...n.blocks.map((b) => b.outline), ...n.models.map((m) => m.rings[0])];
  // Beside the project, trees stand on the finished ground.
  const later = (t: SimTree): SimTree => (n.finished ? { ...t, z: groundAt(n.finished, t.at) } : t);
  return {
    solids: [...drawn, ...models], treesBefore, finished: n.finished?.patches?.at(-1) ?? null,
    trees: [...treesBefore.filter((t) => !under.some((r) => inside(t.at, r))), ...trees.filter((t) => t.planted)].map(later),
  };
}

/** The ground a state stands on: finished beside the project, else as IGN measured it. */
export const soilOf = (n: SiteState, project: boolean): Ground | null => (project && n.finished) || (n.site?.ground ?? null);

/** What the figures leave out of the site, in words. */
export function counted(n: SiteState): { blocks: number; roofs: number; sure: number; near: number; parcel: boolean } {
  const all = n.site?.neighbours ?? [];
  const known = all.filter((b) => !b.onParcel);
  return {
    blocks: all.filter((b) => !neighbourTriangles(b)).length, roofs: known.filter((b) => b.roof && b.roof.method !== 'bloc').length,
    sure: known.filter((b) => sureRoof(b.roof)).length, near: known.length, parcel: all.some((b) => b.onParcel),
  };
}
const NAMES = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
export const sideOf = (x: number, y: number): string => NAMES[Math.round((((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) / 45) % 8];
/** « l’est », « le nord ». */
export const the = (side: string): string => (/^[eo]/.test(side) ? `l’${side}` : `le ${side}`);
