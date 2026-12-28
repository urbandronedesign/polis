/** Puts the two fronts of a section where they were measured (cadastre), when the solids of the workshop come from BD TOPO. Pure. */

import type { Pt } from '../../volume/frame';
import { sliceSite, type Cut } from '../../volume/section';
import type { Solid } from '../../volume/shade';
import type { Profile } from './profiles';

/** Less than this is not seen on paper (m). */
const SEEN = 0.05;

/** The front buildings, moved as they are along the section: roofs and depth unchanged. `ids`: BD TOPO's, in the order of `solids`. */
export function fitFronts(solids: Solid[], ids: (string | undefined)[], p: Profile): Solid[] {
  const by = new Map<string, Pt>();
  for (const [s, way] of [[p.left, -1], [p.rightSide, 1]] as const) {
    if (!s.id || s.wall === null || s.model === null || Math.abs(s.wall - s.model) < SEEN) continue;
    const d = (s.wall - s.model) * way;
    by.set(s.id, [p.right[0] * d, p.right[1] * d]);
  }
  return solids.map((s, i) => {
    const m = by.get(ids[i] ?? '');
    if (!m) return s;
    const go = <T extends readonly number[]>(q: T): T => [q[0] + m[0], q[1] + m[1], ...q.slice(2)] as unknown as T;
    return {
      ...s, rings: s.rings.map((r) => r.map(go)), box: [s.box[0] + m[0], s.box[1] + m[1], s.box[2] + m[0], s.box[3] + m[1]],
      ...(s.roof ? { roof: { ...s.roof, faces: s.roof.faces.map((f) => ({ ...f, ring: f.ring.map(go), ...(f.holes ? { holes: f.holes.map((h) => h.map(go)) } : {}) })) } } : {}),
    };
  });
}

/** Width as the section shows it: between the first walls met from the middle, `half` metres from the start of the cut. Low things are not fronts. */
export function drawnWidth(solids: Solid[], cut: Cut, half: number): number | null {
  const all = sliceSite(cut, [0, 2 * half], solids, { blocks: [], baseZ: 0, testRule: false, testSides: [] }, null).neighbours.filter((s) => s.z1 - s.z0 >= 2.5);
  if (all.some((s) => s.from < half && s.to > half)) return null;
  const [l, r] = [Math.max(...all.filter((s) => s.to <= half).map((s) => s.to)), Math.min(...all.filter((s) => s.from >= half).map((s) => s.from))];
  return Number.isFinite(l) && Number.isFinite(r) ? r - l : null;
}
