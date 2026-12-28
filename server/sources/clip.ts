/** Does a published shape meet the place asked for? The services' own question, answered here on a wider square. */

export type Spot = [number, number];
export interface Shape { type: string; coordinates: unknown }
/** Points, lines, and areas (rings, even-odd), flattened. */
interface Parts { points: Spot[]; lines: Spot[][]; areas: Spot[][][] }

export interface Box { w: number; s: number; e: number; n: number }
export const ringOf = (b: Box): Spot[] => [[b.w, b.s], [b.e, b.s], [b.e, b.n], [b.w, b.n], [b.w, b.s]];

function partsOf(g: Shape): Parts {
  const c = g.coordinates;
  const none: Parts = { points: [], lines: [], areas: [] };
  switch (g.type) {
    case 'Point': return { ...none, points: [c as Spot] };
    case 'MultiPoint': return { ...none, points: c as Spot[] };
    case 'LineString': return { ...none, lines: [c as Spot[]] };
    case 'MultiLineString': return { ...none, lines: c as Spot[][] };
    case 'Polygon': return { ...none, areas: [c as Spot[][]] };
    case 'MultiPolygon': return { ...none, areas: c as Spot[][][] };
    case 'GeometryCollection': {
      const all = ((g as unknown as { geometries?: Shape[] }).geometries ?? []).map(partsOf);
      return { points: all.flatMap((p) => p.points), lines: all.flatMap((p) => p.lines), areas: all.flatMap((p) => p.areas) };
    }
    default: throw new Error(`forme inconnue : ${g.type}`);
  }
}

export function boxOf(g: Shape): Box {
  const { points, lines, areas } = partsOf(g);
  const b = { w: Infinity, s: Infinity, e: -Infinity, n: -Infinity };
  for (const [x, y] of [points, ...lines, ...areas.flat()].flat()) {
    b.w = Math.min(b.w, x); b.e = Math.max(b.e, x); b.s = Math.min(b.s, y); b.n = Math.max(b.n, y);
  }
  return b;
}
export const apart = (a: Box, b: Box): boolean => a.w > b.e || a.e < b.w || a.s > b.n || a.n < b.s;

const side = (a: Spot, b: Spot, p: Spot): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const between = (a: Spot, b: Spot, p: Spot): boolean => p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
/** Crossing or touching. */
function cross(a: Spot, b: Spot, c: Spot, d: Spot): boolean {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) return false;
  const [p, q, r, s] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)];
  if (((p > 0 && q < 0) || (p < 0 && q > 0)) && ((r > 0 && s < 0) || (r < 0 && s > 0))) return true;
  return (p === 0 && between(a, b, c)) || (q === 0 && between(a, b, d)) || (r === 0 && between(c, d, a)) || (s === 0 && between(c, d, b));
}
const linesMeet = (a: Spot[], b: Spot[]): boolean => a.some((_, i) => i > 0 && b.some((__, j) => j > 0 && cross(a[i - 1], a[i], b[j - 1], b[j])));

/** Inside or on the outline; courtyards are outside. */
function holds(area: Spot[][], p: Spot): boolean {
  let odd = false;
  for (const ring of area) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]];
      if (side(a, b, p) === 0 && between(a, b, p)) return true;
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1])) odd = !odd;
    }
  }
  return odd;
}

/** `place`: a polygon or several. Sharing only a limit counts, as it does for the services. */
export function meets(g: Shape, place: Shape): boolean {
  if (apart(boxOf(g), boxOf(place))) return false;
  const [it, here] = [partsOf(g), partsOf(place).areas];
  return here.some((area) => it.points.some((p) => holds(area, p))
    || it.lines.some((l) => l.some((p) => holds(area, p)) || area.some((r) => linesMeet(l, r)))
    || it.areas.some((a) => holds(area, a[0][0]) || holds(a, area[0][0]) || a.some((r) => area.some((s) => linesMeet(r, s)))));
}
export const polygonOf = (b: Box): Shape => ({ type: 'Polygon', coordinates: [ringOf(b)] });
/** Inside the box, limits included. */
export const within = ([x, y]: Spot, b: Box): boolean => x >= b.w && x <= b.e && y >= b.s && y <= b.n;
