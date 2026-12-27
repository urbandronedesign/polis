/**
 * Geodesic geometry helpers for parcel polygons (WGS84 lon/lat).
 * Pure + unit-tested. `polygonAreaM2` matches the standard spherical-excess ring
 * area used by turf.js, accurate to a fraction of a % at parcel scale.
 */

import type { Geometry, Position } from './apicarto';

const R = 6378137; // WGS84 mean radius (m)
const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two lon/lat points. */
export function haversineM(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

/** Signed area (m²) of a single linear ring of [lon,lat] positions. */
function ringAreaM2(ring: Position[]): number {
  const n = ring.length;
  if (n < 3) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[(i + 1) % n];
    total += toRad(lon2 - lon1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  return (total * R * R) / 2;
}

/** Absolute area (m²) of a Polygon / MultiPolygon (outer minus holes). */
export function polygonAreaM2(geom: Geometry): number {
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates as Position[][];
    if (!rings.length) return 0;
    let a = Math.abs(ringAreaM2(rings[0]));
    for (let i = 1; i < rings.length; i++) a -= Math.abs(ringAreaM2(rings[i]));
    return Math.max(0, a);
  }
  if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as Position[][][];
    return polys.reduce(
      (sum, rings) => sum + polygonAreaM2({ type: 'Polygon', coordinates: rings }),
      0,
    );
  }
  return 0;
}

/** Rough centroid (mean of outer-ring vertices) — good enough for map centring. */
export function centroid(geom: Geometry): Position {
  let ring: Position[] = [];
  if (geom.type === 'Polygon') ring = (geom.coordinates as Position[][])[0] ?? [];
  else if (geom.type === 'MultiPolygon')
    ring = ((geom.coordinates as Position[][][])[0] ?? [])[0] ?? [];
  else if (geom.type === 'Point') return geom.coordinates as Position;
  if (!ring.length) return [0, 0];
  // Drop the duplicated closing vertex so it doesn't bias the mean.
  const first = ring[0];
  const last = ring[ring.length - 1];
  const pts = ring.length > 1 && first[0] === last[0] && first[1] === last[1]
    ? ring.slice(0, -1)
    : ring;
  const [sx, sy] = pts.reduce(([ax, ay], [x, y]) => [ax + x, ay + y], [0, 0]);
  return [sx / pts.length, sy / pts.length];
}

/** Bounding box [minLon, minLat, maxLon, maxLat] of a geometry. */
export function bbox(geom: Geometry): [number, number, number, number] {
  let ring: Position[] = [];
  if (geom.type === 'Polygon') ring = (geom.coordinates as Position[][]).flat();
  else if (geom.type === 'MultiPolygon') ring = (geom.coordinates as Position[][][]).flat(2);
  else if (geom.type === 'Point') {
    const [x, y] = geom.coordinates as Position;
    return [x, y, x, y];
  }
  let minLon = Infinity,
    minLat = Infinity,
    maxLon = -Infinity,
    maxLat = -Infinity;
  for (const [x, y] of ring) {
    if (x < minLon) minLon = x;
    if (y < minLat) minLat = y;
    if (x > maxLon) maxLon = x;
    if (y > maxLat) maxLat = y;
  }
  return [minLon, minLat, maxLon, maxLat];
}

/** Every ring of a polygonal geometry, holes included (even-odd fill). */
function ringsOf(geom: Geometry): Position[][] {
  if (geom.type === 'Polygon') return geom.coordinates as Position[][];
  if (geom.type === 'MultiPolygon') return (geom.coordinates as Position[][][]).flat();
  return [];
}

/** Longitudes where a parallel crosses the polygon, ascending: [in, out, in, out…]. */
function crossings(rings: Position[][], lat: number): number[] {
  const xs: number[] = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[j];
      const [x2, y2] = ring[i];
      if (y1 > lat !== y2 > lat) xs.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1));
    }
  }
  return xs.sort((a, b) => a - b);
}

/** Is the point inside the polygon (holes excluded)? */
export function containsPoint(geom: Geometry, lon: number, lat: number): boolean {
  return crossings(ringsOf(geom), lat).filter((x) => x > lon).length % 2 === 1;
}

/** Distance (m) from a point to a polygon's outline; 0 when the point is inside. */
export function distanceToM(geom: Geometry, lon: number, lat: number): number {
  if (containsPoint(geom, lon, lat)) return 0;
  // Local plane centred on the point: exact enough at parcel scale.
  const kx = toRad(1) * R * Math.cos(toRad(lat));
  const ky = toRad(1) * R;
  let best = Infinity;
  for (const ring of ringsOf(geom)) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % ring.length];
      const x1 = (ax - lon) * kx;
      const y1 = (ay - lat) * ky;
      const dx = (bx - ax) * kx;
      const dy = (by - ay) * ky;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.min(1, Math.max(0, -(x1 * dx + y1 * dy) / len2)) : 0;
      best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
    }
  }
  return best;
}

/** Metres of a line lying in a polygon or within `reachM` of it, measured every quarter metre. */
export function lengthBeside(geom: Geometry, line: { type: string; coordinates: unknown }, reachM: number): number {
  const parts = (line.type === 'MultiLineString' ? line.coordinates : line.type === 'LineString' ? [line.coordinates] : []) as Position[][];
  const [w, s, e, n] = bbox(geom);
  const ky = toRad(1) * R;
  const kx = ky * Math.cos(toRad((s + n) / 2));
  const [dx, dy] = [reachM / kx, reachM / ky];
  let total = 0;
  for (const pts of parts) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    if (Math.max(a[0], b[0]) < w - dx || Math.min(a[0], b[0]) > e + dx || Math.max(a[1], b[1]) < s - dy || Math.min(a[1], b[1]) > n + dy) continue;
    const m = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky);
    const steps = Math.max(1, Math.round(m / 0.25));
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const [x, y] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (x >= w - dx && x <= e + dx && y >= s - dy && y <= n + dy && distanceToM(geom, x, y) <= reachM) total += m / steps;
    }
  }
  return total;
}

/**
 * Share (0..1) of `subject` covered by the union of `covers`, measured along
 * evenly spaced parallels. Tells a zone that really covers part of a parcel from
 * one that only touches its limit.
 */
export function coveredShare(subject: Geometry, covers: Geometry[], rows = 400): number {
  const [, minLat, , maxLat] = bbox(subject);
  if (!(maxLat > minLat)) return 0;
  const subjectRings = ringsOf(subject);
  const coverRings = covers.map(ringsOf);
  let total = 0;
  let covered = 0;
  for (let r = 0; r < rows; r++) {
    const lat = minLat + ((r + 0.5) / rows) * (maxLat - minLat);
    const inside = crossings(subjectRings, lat);
    if (!inside.length) continue;
    // Spans of every cover on this parallel, sorted so overlaps count once.
    const spans: [number, number][] = [];
    for (const rings of coverRings) {
      const xs = crossings(rings, lat);
      for (let i = 0; i + 1 < xs.length; i += 2) spans.push([xs[i], xs[i + 1]]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i + 1 < inside.length; i += 2) {
      const end = inside[i + 1];
      total += end - inside[i];
      let from = inside[i];
      for (const [a, b] of spans) {
        const lo = Math.max(from, a);
        const hi = Math.min(end, b);
        if (hi > lo) {
          covered += hi - lo;
          from = hi;
        }
      }
    }
  }
  return total > 0 ? covered / total : 0;
}
