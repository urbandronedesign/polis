/** European grid of INSEE's squares (EPSG:3035, equal areas, GRS 80) to longitude and latitude. Pure. */

const [A, E2, LAT0, LON0] = [6378137, 0.0066943800229, (52 * Math.PI) / 180, 10];
const E = Math.sqrt(E2);
const q = (s: number) => (1 - E2) * (s / (1 - E2 * s * s) - Math.log((1 - E * s) / (1 + E * s)) / (2 * E));
const QP = q(1);
const RQ = A * Math.sqrt(QP / 2);
const B1 = Math.asin(q(Math.sin(LAT0)) / QP);
const D = (A * Math.cos(LAT0)) / Math.sqrt(1 - E2 * Math.sin(LAT0) ** 2) / (RQ * Math.cos(B1));

export function fromLaea(x: number, y: number): [number, number] {
  const [u, v] = [(x - 4321000) / D, (y - 3210000) * D];
  const r = Math.hypot(u, v);
  if (!r) return [LON0, 52];
  const c = 2 * Math.asin(r / (2 * RQ));
  const b = Math.asin(Math.cos(c) * Math.sin(B1) + (v * Math.sin(c) * Math.cos(B1)) / r);
  const lon = LON0 + (Math.atan2(u * Math.sin(c), r * Math.cos(B1) * Math.cos(c) - v * Math.sin(B1) * Math.sin(c)) * 180) / Math.PI;
  const lat = b + (E2 / 3 + (31 * E2 ** 2) / 180 + (517 * E2 ** 3) / 5040) * Math.sin(2 * b) + ((23 * E2 ** 2) / 360 + (251 * E2 ** 3) / 3780) * Math.sin(4 * b) + ((761 * E2 ** 3) / 45360) * Math.sin(6 * b);
  return [lon, (lat * 180) / Math.PI];
}
