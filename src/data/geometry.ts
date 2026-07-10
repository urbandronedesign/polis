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
