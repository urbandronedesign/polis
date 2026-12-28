/** Reads the pictures of the ground and counts them, away from the page. One question at a time, answered by its number. */

import { useGateway } from '../../data/gateway';
import { crown, readClasses, unseen } from '../../context/themes/environnement/canopy';
import type { Poly } from '../../context/geo';
import type { Pt } from '../../volume/frame';
import { areasOf, built, CELL, COSIA, pack, partOf, readColours, sharesOf, SIDE, unpack, ZONES, zonesOf, type CoverId, type Second, type Shares, type ZoneId } from './cover';

export interface Count { covers: string[]; laser: string | null; parcel: Poly[]; streets: { line: Pt[]; width: number | null; nature: string | null }[] | null; buildings: Poly[] | null }
export interface Counted {
  dates: { shares: Record<ZoneId, Shares | null>; areas: Record<CoverId, Poly | null> }[];
  second: Record<ZoneId, Second>;
}
export type Ask = { id: number; key?: string | null } & ({ type: 'cover'; url: string } | { type: 'laser'; classes: string; heights: string } | ({ type: 'count' } & Count));
export type Answer = { id: number } & ({ text: string } | { counted: Counted } | { error: string });

const WAIT = 40_000;
async function picture(url: string): Promise<Uint8ClampedArray> {
  const res = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
  if (!res.ok) throw new Error(`l’IGN répond HTTP ${res.status}`);
  // WMS answers its errors as XML, with a success code.
  if (!/^image\/png/.test(res.headers.get('content-type') ?? '')) throw new Error('réponse inattendue de l’IGN');
  const img = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
  if (img.width !== SIDE || img.height !== SIDE) throw new Error('réponse incomplète de l’IGN');
  const c = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
  c.drawImage(img, 0, 0);
  img.close();
  return c.getImageData(0, 0, SIDE, SIDE).data;
}
async function heights(url: string): Promise<Float32Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
  const bytes = await res.arrayBuffer();
  if (!res.ok || bytes.byteLength !== SIDE * SIDE * 4) throw new Error('réponse incomplète de l’IGN');
  return new Float32Array(bytes);
}

/** 1 = vegetation of 3 m and more, 2 = not surveyed, 3 = something else. */
async function laser(classes: string, tall: string): Promise<string> {
  const [rgba, h] = await Promise.all([picture(classes), heights(tall)]);
  const cls = readClasses(rgba);
  const lost = unseen(cls, h, SIDE, SIDE, CELL);
  const green = crown(cls, h, SIDE, SIDE, 3);
  return pack(Uint8Array.from(cls, (_, i) => (lost[i] ? 2 : green[i] >= 0.5 ? 1 : 3)));
}

function count(q: Count): Counted {
  const zones = zonesOf(q.parcel, q.streets);
  const all = <T>(f: (z: Uint8Array) => T, none: T) => Object.fromEntries(ZONES.map(({ id }) => [id, zones[id] ? f(zones[id]) : none])) as Record<ZoneId, T>;
  const walls = q.buildings && built(q.buildings);
  const seen = q.laser === null ? null : unpack(q.laser, SIDE * SIDE);
  const green = seen?.map((v) => +(v === 1));
  const blind = seen?.map((v) => +(v === 2));
  return {
    dates: q.covers.map((s) => { const cls = unpack(s, SIDE * SIDE); return { shares: all((z) => sharesOf(cls, z), null), areas: areasOf(cls) }; }),
    second: all((z): Second => ({ bati: walls && partOf(walls, z), arbres: green && blind && partOf(blind, z) < 1 ? partOf(green, z) : null }), { bati: null, arbres: null }),
  };
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer): void };
scope.onmessage = async ({ data }) => {
  useGateway(data.key);
  try {
    if (data.type === 'count') return scope.postMessage({ id: data.id, counted: count(data) });
    if (data.type === 'laser') return scope.postMessage({ id: data.id, text: await laser(data.classes, data.heights) });
    const cls = readColours(await picture(data.url), SIDE, SIDE);
    // The whole square without a class: not published here, never « nothing there ».
    if (cls.every((v) => !v || v === COSIA.length)) throw new Error('pas de carte ici à cette date');
    scope.postMessage({ id: data.id, text: pack(cls) });
  } catch (e) {
    const x = e as Error;
    scope.postMessage({ id: data.id, error: x.name === 'TimeoutError' ? 'l’IGN ne répond pas' : x instanceof TypeError ? 'connexion impossible' : x.message });
  }
};
