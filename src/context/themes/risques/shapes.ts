/** Small polygon tools for the risk maps. Pure. */

import { signedArea, type Pt } from '../../../volume/frame';
import { areaIn, clipRing, hatch, type Box, type Poly } from '../../geo';

export function inRing([x, y]: Pt, r: Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
  }
  return odd;
}
export const inPoly = (p: Pt, a: Poly): boolean => inRing(p, a.ring) && !a.holes.some((h) => inRing(p, h));
export const inAny = (p: Pt, all: Poly[]): boolean => all.some((a) => inPoly(p, a));

/** Rings of one even-odd shape, sorted into outer rings with their own holes. */
export function nest(rings: Pt[][]): Poly[] {
  const sorted = rings.filter((r) => r.length >= 3).map((r) => ({ r, a: Math.abs(signedArea(r)) })).filter((x) => x.a > 0.01).sort((a, b) => b.a - a.a);
  const out: (Poly & { a: number })[] = [];
  for (const { r, a } of sorted) {
    // Most of a few vertices: one alone may sit on a shared edge.
    const at = [0, 1 / 3, 2 / 3].map((t) => r[Math.floor(t * r.length)]);
    const parent = [...out].reverse().find((o) => o.a > a && at.filter((p) => inRing(p, o.ring)).length >= 2
      && at.filter((p) => o.holes.some((h) => inRing(p, h))).length < 2);
    if (parent) parent.holes.push(r);
    else out.push({ ring: r, holes: [], a });
  }
  return out.map(({ ring, holes }) => ({ ring, holes }));
}

export function boxOf(polys: Poly[]): Box {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of polys) for (const [x, y] of p.ring) {
    b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
    b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
  }
  return b;
}

/** A point well inside the visible part of a shape, and the width there; null when nothing is visible. */
export function middle(polys: Poly[], b: Box): { at: Pt; width: number } | null {
  let best: { at: Pt; width: number } | null = null;
  for (const p of polys) {
    const rings = [p.ring, ...p.holes].map((r) => clipRing(r, b)).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const e = boxOf([{ ring: rings[0], holes: [] }]);
    for (const [a, c] of hatch(rings, Math.max((e.y1 - e.y0) / 9.3, 0.05), 0)) {
      const width = c[0] - a[0];
      if (width > (best?.width ?? 0)) best = { at: [(a[0] + c[0]) / 2, a[1]], width };
    }
  }
  return best;
}

export const visible = (polys: Poly[], b: Box): boolean => polys.some((p) => areaIn(p, b) > 0.5);
/** Part of the box covered, by strips. Shapes of one source often overlap: adding their areas would count twice. */
export function covered(polys: Poly[], b: Box, strips = 200): number {
  const step = (b.y1 - b.y0) / strips;
  const rows: [number, number][][] = Array.from({ length: strips }, () => []);
  for (const p of polys) {
    const xs = new Map<number, number[]>();
    for (const r of [p.ring, ...p.holes]) for (let i = 0; i < r.length; i++) {
      const [[ax, ay], [bx, by]] = [r[i], r[(i + 1) % r.length]];
      const from = Math.max(0, Math.ceil((Math.min(ay, by) - b.y0) / step - 0.5));
      for (let k = from; k < strips; k++) {
        const y = b.y0 + (k + 0.5) * step;
        if (ay > y === by > y) { if (y > Math.max(ay, by)) break; continue; }
        xs.set(k, [...(xs.get(k) ?? []), ax + ((y - ay) / (by - ay)) * (bx - ax)]);
      }
    }
    for (const [k, v] of xs) {
      v.sort((c, d) => c - d);
      for (let i = 0; i + 1 < v.length; i += 2) rows[k].push([Math.max(v[i], b.x0), Math.min(v[i + 1], b.x1)]);
    }
  }
  let sum = 0;
  // `d > c`: once cut to the box, a stretch lying wholly to its right runs backwards and would be taken away.
  for (const r of rows) {
    let end = b.x0;
    for (const [c, d] of r.sort((x, y) => x[0] - y[0])) if (d > c && d > end) { sum += d - Math.max(c, end); end = d; }
  }
  return sum / strips / (b.x1 - b.x0);
}
export const share = (polys: Poly[], b: Box): string => {
  const s = covered(polys, b);
  if (s <= 0 && visible(polys, b)) return '< 1 %';
  return s <= 0 ? 'absente' : s < 0.01 ? '< 1 %' : `${Math.round(s * 100)} %`;
};

function toSegment([x, y]: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
const cross = (a: Pt, b: Pt, c: Pt): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Metres between two shapes; 0 when they touch or overlap. */
export function gap(a: Poly, b: Poly): number {
  if (inPoly(a.ring[0], b) || inPoly(b.ring[0], a)) return 0;
  let d = Infinity;
  const rb = [b.ring, ...b.holes];
  for (const ra of [a.ring, ...a.holes]) for (let i = 0; i < ra.length; i++) {
    const [p, q] = [ra[i], ra[(i + 1) % ra.length]];
    for (const r of rb) for (let j = 0; j < r.length; j++) {
      const [s, t] = [r[j], r[(j + 1) % r.length]];
      if (cross(p, q, s) * cross(p, q, t) < 0 && cross(s, t, p) * cross(s, t, q) < 0) return 0;
      d = Math.min(d, toSegment(p, s, t), toSegment(s, p, q));
    }
  }
  return d;
}
/** The studied place: the parcel, or a 1 m square around the point. */
export const place = (parcel: Poly[]): Poly[] => (parcel.length ? parcel : [{ ring: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], holes: [] }]);
export const gapTo = (here: Poly[], polys: Poly[]): number => Math.min(Infinity, ...here.flatMap((h) => polys.map((p) => gap(h, p))));
/**
 * Whether a zone reaches into the place. Zones follow the edges of parcels, give or take some decimetres: a neighbour's
 * zone along the shared edge is not on this parcel. Only what lies 1 m or more inside counts (less in a very narrow parcel).
 */
export function within(here: Poly[]): (polys: Poly[]) => boolean {
  const depth = (p: Pt): number => (inAny(p, here) ? Math.min(...here.flatMap((h) => [h.ring, ...h.holes].flatMap((r) => r.map((a, i) => toSegment(p, a, r[(i + 1) % r.length]))))) : 0);
  const b = boxOf(here);
  const step = Math.max(0.05, Math.min(1, (b.x1 - b.x0) / 6, (b.y1 - b.y0) / 6), Math.sqrt(((b.x1 - b.x0) * (b.y1 - b.y0)) / 4000));
  const all: { p: Pt; d: number }[] = [];
  for (let y = b.y0 + step / 2; y < b.y1; y += step) for (let x = b.x0 + step / 2; x < b.x1; x += step) { const d = depth([x, y]); if (d > 0) all.push({ p: [x, y], d }); }
  const margin = Math.min(1, all.reduce((m, a) => Math.max(m, a.d), 0) / 2);
  const deep = all.filter((a) => a.d >= margin).map((a) => a.p);
  // The corners of the zone too: a small one may fall between the samples.
  return (polys) => deep.some((p) => inAny(p, polys)) || polys.some((z) => z.ring.some((p) => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1 && depth(p) >= margin));
}
export const pointGap = (here: Poly[], p: Pt): number =>
  (inAny(p, here) ? 0 : Math.min(...here.flatMap((h) => h.ring.map((a, i) => toSegment(p, a, h.ring[(i + 1) % h.ring.length])))));
