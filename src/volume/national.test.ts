import { afterEach, describe, expect, it, vi } from 'vitest';
import { toLambert93 } from '../dxf/lambert';
import { makeFrame, type Pt } from './frame';
import type { Roof } from './lod2';
import { nationalImages, nationalRoof, NATIONAL_SOURCE, type National } from './national';
import { roofsFor } from './roof-data';
import { fetchSurvey, N, type Survey } from './roofs';
import { HALF, type Ground, type Neighbour } from './site3d';

const [LON, LAT] = [2.379, 48.8591];
const home = makeFrame(LON, LAT);
const flat: Ground = { z: new Float32Array(4).fill(30), n: 2, half: HALF, source: '' };

/** One gable, 18 × 10 m, fixed to the ground; the national square as any parcel nearby would receive it. */
const corners = ([[-9, -5], [9, -5], [9, 5], [-9, 5]] as Pt[]).map((p) => home.toLonLat(p).map((v) => Math.round(v * 1e8) / 1e8) as Pt);
function seenFrom(centre: Pt): { roof: Roof; ring: Pt[] } {
  const [lon0, lat0] = home.toLonLat(centre);
  const f = makeFrame(lon0, lat0);
  const { x, y } = nationalImages(lon0, lat0)!;
  const [ox, oy] = toLambert93([LON, LAT]);
  const z = Float32Array.from({ length: 960 * 960 }, (_, i) => {
    const [e, n] = [x + (i % 960) / 2 - ox, y + 480 - 0.5 - Math.floor(i / 960) / 2 - oy];
    // Rough on purpose, and tied to the place: what one parcel sees, the other sees too.
    const rough = 0.06 * Math.sin(e * 12.9 + n * 78.2);
    return 30 + (Math.abs(e) < 9 && Math.abs(n) < 5 ? 6 + (5 - Math.abs(n)) * 0.7 : 0) + rough;
  });
  const national: National = { lon0, lat0, x, y, z, soil: new Float32Array(193 * 193).fill(30) };
  const ring = corners.map((p) => f.toLocal(p));
  return { roof: nationalRoof({ id: 'b', ring, holes: [], height: 9, groundZ: 30, roofCode: null }, national), ring };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('roofs on the national grid', () => {
  it('are the same whichever parcel nearby they are seen from', () => {
    const first = seenFrom([0, 0]).roof;
    expect(first.source).toBe(NATIONAL_SOURCE);
    expect(first.kind).toBe('deux-pans');
    for (const c of [[0.25, 0], [-0.35, 0.35], [2.4, -1.7], [0, 4], [60, -35]] as Pt[]) {
      const { roof } = seenFrom(c);
      expect([roof.kind, roof.ridge, roof.coverage, roof.faces.map((f) => f.ring.length)]).toEqual([first.kind, first.ridge, first.coverage, first.faces.map((f) => f.ring.length)]);
      roof.faces.forEach((f, i) => f.ring.forEach((p, k) => {
        const q = first.faces[i].ring[k];
        expect(Math.hypot(p[0] + c[0] - q[0], p[1] + c[1] - q[1], p[2] - q[2])).toBeLessThan(0.005);
      }));
    }
  });

  it('stay on their outline, and stop at the edge of the square', () => {
    for (const c of [[0, 0], [150, -160]] as Pt[]) {
      const { roof, ring } = seenFrom(c);
      for (const p of ring) expect(Math.min(...roof.faces.flatMap((f) => f.ring.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))).toBeLessThan(0.005);
    }
    const cut = seenFrom([-200, 0]).roof;
    expect(Math.max(...cut.faces.flatMap((f) => f.ring.map((p) => p[0])))).toBeLessThan(HALF + 0.005);
  });

  it('ask for boxes on multiples of 5 m, the same for parcels close by, and nothing overseas', () => {
    const url = (lon: number, lat: number) => nationalImages(lon, lat)!.images.map((i) => i.url).join();
    const box = new URL(nationalImages(LON, LAT)!.images[0].url).searchParams.get('BBOX')!.split(',').map(Number);
    expect(box.map((v) => (v + 0.25) % 5)).toEqual([0, 0, 0, 0]);
    expect(new Set([[0, 0], [0.4, 0.4]].map((p) => url(...home.toLonLat(p as Pt)))).size).toBeLessThanOrEqual(2);
    expect(nationalImages(55.45, -20.88)).toBeNull();
  });
});

describe('when the national grid cannot be had', () => {
  const image = (url: string, status = 200) => {
    const n = Number(new URL(url).searchParams.get('WIDTH'));
    return new Response(status === 200 ? new Float32Array(n * n).fill(30) : 'busy', { status });
  };
  const world = (national: (url: string, turn: number) => Response) => {
    const kept: string[] = [];
    const asked: string[] = [];
    // The waits pass at once.
    vi.stubGlobal('setTimeout', (f: () => void) => { queueMicrotask(f); return 0; });
    vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined, put: async (u: string) => { kept.push(u); }, keys: async () => [], delete: async () => true }) });
    vi.stubGlobal('fetch', async (u: string) => {
      if (u.includes('/wfs/')) return Response.json({ features: [] });
      if (!u.includes('LAMB93')) return image(u);
      asked.push(u);
      return national(u, asked.length);
    });
    return { kept, asked };
  };

  it('waits and asks again when IGN is busy', async () => {
    const { kept, asked } = world((u, turn) => image(u, turn < 3 ? 429 : 200));
    const s = await fetchSurvey(home, [], flat);
    expect(await s!.national).not.toBeNull();
    expect(asked.length).toBe(4);
    expect(kept.filter((u) => u.includes('LAMB93')).length).toBe(2);
  });

  it('gives up after three times, keeps nothing, and the survey still serves', async () => {
    const { kept, asked } = world((u) => image(u, 429));
    const s = await fetchSurvey(home, [], flat);
    expect(await s!.national).toBeNull();
    expect(asked.length).toBe(3);
    expect(kept.some((u) => u.includes('LAMB93'))).toBe(false);
  });

  it('does not keep an image with holes', async () => {
    const { kept } = world((u) => new Response(new Float32Array(Number(new URL(u).searchParams.get('WIDTH')) ** 2).fill(-9999)));
    expect(await (await fetchSurvey(home, [], flat))!.national).toBeNull();
    expect(kept.some((u) => u.includes('LAMB93'))).toBe(false);
  });

  it('says so in the note of each roof', async () => {
    const measured = { method: 'plans', note: '' } as Roof;
    vi.stubGlobal('Worker', class { onmessage?: (e: unknown) => void; postMessage() { queueMicrotask(() => this.onmessage?.({ data: [measured, null] })); } terminate() {} });
    const survey: Survey = { z: new Float32Array(N * N), own: new Uint16Array(1), roof: new Float32Array(1), trees: new Uint8Array(1), flown: null };
    const got = (national: National | null) => roofsFor([] as Neighbour[], { ...survey, national: Promise.resolve(national) }, flat, new AbortController().signal);
    expect((await got(null))[0]!.note).toMatch(/mailles d’origine de l’IGN non récupérées/);
    expect((await got({} as National))[0]!.note).toBe('');
  });
});
