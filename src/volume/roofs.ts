/**
 * Roofs, courtyards and trees around the parcel as measured by IGN's LiDAR HD, for the
 * sun-hours map: real roofs shade less, or more, than flat-topped blocks. Not drawn: a
 * survey from above says nothing about façades.
 */

import type { Frame, Pt } from './frame';
import { nationalImages, type National } from './national';
import { groundAt, HALF, type Ground, type Neighbour } from './site3d';

/** Cells per side; each is 0.5 m, the LiDAR product's own size. */
export const N = 800;
export const CELL = (2 * HALF) / N;
/** Files kept on this computer: twenty sites, three files and 6.4 MB each. */
const KEEP = 60;

export interface Survey {
  /** N × N altitudes (m NGF) of what is seen from above. Row 0 = north. */
  z: Float32Array;
  /** Building of each cell: its place in the list + 1, or 0. */
  own: Uint16Array;
  roof: Float32Array;
  /** 1 = a tree, or anything of that size that BD TOPO does not know. */
  trees: Uint8Array;
  /** Date of the flight, when IGN gives it. */
  flown: string | null;
  /** The same heights as IGN stores them, for the roofs; null when they could not be had. It never fails. */
  national?: Promise<National | null>;
}

const cellOf = (v: number) => Math.floor((v + HALF) / CELL);
export const cellAt = ([x, y]: Pt): number => {
  const [c, r] = [cellOf(x), cellOf(-y)];
  return c < 0 || r < 0 || c >= N || r >= N ? -1 : r * N + c;
};
export const centreOf = (i: number): Pt => [-HALF + ((i % N) + 0.5) * CELL, HALF - (Math.floor(i / N) + 0.5) * CELL];

/** Marks with `v` the cells whose centre is inside; courtyards are part of `rings`. The square may have any number of cells per side. */
export function fill(rings: Pt[][], out: Uint8Array | Uint16Array, v = 1): void {
  const n = Math.sqrt(out.length);
  const cell = (2 * HALF) / n;
  const ys = rings.flat().map((p) => p[1]);
  const r0 = Math.max(0, Math.floor((HALF - Math.max(...ys)) / cell));
  const r1 = Math.min(n - 1, Math.floor((HALF - Math.min(...ys)) / cell));
  for (let r = r0; r <= r1; r++) {
    const y = HALF - (r + 0.5) * cell;
    const xs: number[] = [];
    for (const ring of rings) {
      ring.forEach(([ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length];
        if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      });
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c1 = Math.min(n - 1, Math.ceil((xs[k + 1] + HALF) / cell - 0.5) - 1);
      for (let c = Math.max(0, Math.ceil((xs[k] + HALF) / cell - 0.5)); c <= c1; c++) out[r * n + c] = v;
    }
  }
}

/** Widens the marks by `k` cells: roofs overhang, and BD TOPO outlines are off by a metre or so. */
export function grow(m: Uint8Array, k: number): Uint8Array {
  const pass = (src: Uint8Array, step: number) => {
    const out = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i++) {
      if (!src[i]) continue;
      const line = step === 1 ? i % N : Math.floor(i / N);
      for (let d = -Math.min(k, line); d <= Math.min(k, N - 1 - line); d++) out[i + d * step] = 1;
    }
    return out;
  };
  return pass(pass(m, 1), N);
}

/** Which building each cell belongs to: its place in the list + 1, or 0. */
export function ownersOf(neighbours: Neighbour[]): Uint16Array {
  const m = new Uint16Array(N * N);
  neighbours.forEach((b, i) => fill([b.ring, ...b.holes], m, i + 1));
  return m;
}

/**
 * Roof altitudes, building by building. The survey blurs walls over a cell or two, and
 * outlines are off by up to a metre: near an edge, a height that falls far from the roof
 * just behind it is replaced by that roof.
 */
export function roofsOf(z: Float32Array, own: Uint16Array): Float32Array {
  const out = new Float32Array(z.length).fill(NaN);
  const same = (i: number, dc: number, dr: number) => {
    const c = (i % N) + dc;
    const r = Math.floor(i / N) + dr;
    return c >= 0 && r >= 0 && c < N && r < N && own[r * N + c] === own[i] ? r * N + c : -1;
  };
  const around: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  let edge: number[] = [];
  for (let i = 0; i < z.length; i++) {
    if (!own[i]) continue;
    if ([[-2, 0], [2, 0], [0, -2], [0, 2], ...around].every(([c, r]) => same(i, c, r) >= 0)) out[i] = z[i];
    else edge.push(i);
  }
  while (edge.length) {
    const set: [number, number][] = [];
    const later: number[] = [];
    for (const i of edge) {
      let sum = 0;
      let n = 0;
      for (const [c, r] of around) {
        const k = same(i, c, r);
        if (k >= 0 && !Number.isNaN(out[k])) { sum += out[k]; n++; }
      }
      if (n) set.push([i, Math.abs(z[i] - sum / n) < 1 ? z[i] : sum / n]);
      else later.push(i);
    }
    // Too narrow to have a middle: as surveyed.
    if (!set.length) for (const i of later) set.push([i, z[i]]);
    for (const [i, v] of set) out[i] = v;
    edge = later.length === edge.length ? [] : later;
  }
  return out;
}

/** Cells that rise more than 2.5 m, with enough company to be a tree rather than a lamp post or a parked van. */
export function treesOf(z: Float32Array, near: Uint8Array, ground: Ground): Uint8Array {
  const high = z.map((v, i) => (!near[i] && v - groundAt(ground, centreOf(i)) > 2.5 ? 1 : 0));
  const out = new Uint8Array(z.length);
  for (let i = 0; i < z.length; i++) {
    if (!high[i]) continue;
    let n = 0;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) n += high[i + r * N + c] ?? 0;
    out[i] = +(n >= 13);
  }
  return out;
}

/** Altitudes that cast shade. `parcel`: emptied for the project, with the buildings mostly on it; null leaves everything standing. Cars and street furniture are left out. */
export function surface(survey: Survey, ground: Ground, neighbours: Neighbour[], parcel: Pt[][] | null, trees: boolean): Float32Array {
  const gone = new Uint8Array(N * N);
  if (parcel) {
    for (const p of parcel) fill([p], gone);
    survey.own.forEach((v, i) => { if (v && neighbours[v - 1].onParcel) gone[i] = 1; });
  }
  return survey.z.map((z, i) => (gone[i] ? groundAt(ground, centreOf(i)) : survey.own[i] ? survey.roof[i] : trees && survey.trees[i] ? z : groundAt(ground, centreOf(i))));
}

export interface Relief { z: Float32Array; max: number }
export const reliefOf = (z: Float32Array): Relief => ({ z, max: z.reduce((a, b) => Math.max(a, b), -Infinity) });

/**
 * Distance at which the ray first meets the surface, cell by cell, so that no corner is
 * skipped; null when it gets away. `d` is a unit vector (x east, y north, z up).
 * `leave`: a ray that starts under the surface (a camera in a tree) first gets out of it.
 */
export function hitRelief({ z, max }: Relief, [ox, oy, oz]: number[], [dx, dy, dz]: number[], start = 0, leave = false): number | null {
  let t = start;
  if (oz + dz * t > max) {
    if (dz >= 0) return null;
    t = (max - oz) / dz;
  }
  // Enter the square, if the ray starts outside it.
  for (const [o, d] of [[ox, dx], [oy, dy]]) {
    if (Math.abs(o + d * t) < HALF) continue;
    if (Math.abs(d) < 1e-9) return null;
    const enter = (-Math.sign(d) * (HALF - 1e-4) - o) / d;
    if (enter < t) return null;
    t = enter;
  }
  let c = Math.floor((ox + dx * t + HALF) / CELL);
  let r = Math.floor((HALF - oy - dy * t) / CELL);
  const [sc, sr] = [Math.sign(dx), -Math.sign(dy)];
  // Distances to the next cell border, eastwards or westwards, then northwards or southwards.
  const [tc, tr] = [sc ? CELL / Math.abs(dx) : Infinity, sr ? CELL / Math.abs(dy) : Infinity];
  let nc = sc ? (-HALF + (c + (sc > 0 ? 1 : 0)) * CELL - ox) / dx : Infinity;
  let nr = sr ? (HALF - (r + (sr > 0 ? 1 : 0)) * CELL - oy) / dy : Infinity;
  let under = leave;
  while (c >= 0 && r >= 0 && c < N && r < N) {
    const h = oz + dz * t;
    if (h > max && dz >= 0) return null;
    const top = z[r * N + c];
    const out = Math.min(nc, nr);
    if (h >= top) under = false;
    if (!under) {
      if (h < top) return t;
      if (oz + dz * out < top) return (top - oz) / dz;
    }
    if (out === Infinity) return null;
    t = out;
    if (nc < nr) { c += sc; nc += tc; } else { r += sr; nr += tr; }
  }
  return null;
}

// --- loading -----------------------------------------------------------------

/** Kept on this computer: opening the same site again downloads nothing. */
async function stored(url: string, good: (r: Response) => Promise<boolean> = async () => true): Promise<Response> {
  const box = await globalThis.caches?.open('polis-lidar').catch(() => undefined);
  const known = await box?.match(url);
  if (known) return known;
  let res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  // Too many requests, or busy: twice more, after the wait asked for, or a few seconds.
  for (const wait of [3, 10]) {
    if (res.status !== 429 && res.status !== 503) break;
    const asked = Number(res.headers.get('retry-after'));
    await new Promise((r) => setTimeout(r, 1000 * Math.min(30, asked > 0 ? asked : wait)));
    res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  }
  // WMS answers its errors as XML, with a success code.
  if (!res.ok || /xml|html/.test(res.headers.get('content-type') ?? '')) throw new Error(`IGN HTTP ${res.status}`);
  // "No survey here yet" is not kept: IGN may add one.
  if (box && await good(res.clone())) {
    try {
      await box.put(url, res.clone());
      const keys = await box.keys();
      for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) await box.delete(k);
    } catch { /* disk full: it still works, without keeping */ }
  }
  return res;
}

async function dateOf(type: string, field: string, lonLat: [number, number]): Promise<string | null> {
  const [lon, lat] = lonLat;
  const e = 1e-5;
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: type, OUTPUTFORMAT: 'application/json', COUNT: '1', PROPERTYNAME: field,
    BBOX: `${lat - e},${lon - e},${lat + e},${lon + e},urn:ogc:def:crs:EPSG::4326`,
  });
  try {
    const j = (await (await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(6000) })).json()) as { features: { properties: Record<string, unknown> }[] };
    const v = String(j.features[0]?.properties[field] ?? '').slice(0, 10);
    return /^\d{4}-\d\d-\d\d$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** A hole would be a false pit or tower: all or nothing. */
const complete = (b: ArrayBuffer, cells = N * N) => b.byteLength === cells * 4 && new Float32Array(b).every((v) => v > -50 && v < 5000);

/** One image after the other: IGN limits how many are asked for. */
async function fetchNational({ lon0, lat0 }: Frame): Promise<National | null> {
  const at = nationalImages(lon0, lat0);
  if (!at) return null;
  const got: Float32Array[] = [];
  try {
    for (const { url, cells } of at.images) {
      const b = await (await stored(url, async (r) => complete(await r.arrayBuffer(), cells))).arrayBuffer();
      if (!complete(b, cells)) return null;
      got.push(new Float32Array(b));
    }
  } catch {
    return null;
  }
  return { lon0, lat0, x: at.x, y: at.y, z: got[0], soil: got[1] };
}

/** Null where IGN has no LiDAR surface yet: flat-topped blocks are used instead. */
export async function fetchSurvey(f: Frame, neighbours: Neighbour[], ground: Ground): Promise<Survey | null> {
  const [w, s] = f.toLonLat([-HALF, -HALF]);
  const [e, n] = f.toLonLat([HALF, HALF]);
  const url = `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({
    SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G', STYLES: '', CRS: 'EPSG:4326',
    WIDTH: String(N), HEIGHT: String(N), FORMAT: 'image/x-bil;bits=32', BBOX: [s, w, n, e].join(','),
  })}`;
  const [heights, flown] = await Promise.all([
    stored(url, async (r) => complete(await r.arrayBuffer())).then((r) => r.arrayBuffer()),
    dateOf('IGNF_LIDAR-HD_METADONNEE:metadata', 'date_fin_acquisition', [f.lon0, f.lat0]),
  ]);
  if (!complete(heights)) return null;
  const z = new Float32Array(heights);
  const own = ownersOf(neighbours);
  return { z, own, roof: roofsOf(z, own), trees: treesOf(z, grow(Uint8Array.from(own, (v) => +(v > 0)), 3), ground), flown, national: fetchNational(f) };
}
