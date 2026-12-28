/** Asks the real services: only when told to (POLIS_LIVE=1). The same functions of the app, directly and through the store, must give the same. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Geometry, ParcelFeature } from '../../src/data/apicarto';
import { realAddress, serviceOf } from '../../src/data/sources';
import { Broker } from './broker';
import { overHttps } from './net';
import { Store } from './store';

const PARCELS: Record<string, [number, number][]> = {
  paris: [[2.379024, 48.859014], [2.379326, 48.859209], [2.3522, 48.8566], [2.3376, 48.8606], [2.2950, 48.8738], [2.3470, 48.8867], [2.3700, 48.8330], [2.3870, 48.8650], [2.3070, 48.8400], [2.3990, 48.8480]],
  nantes: [[-1.5570, 47.2235], [-1.5600, 47.2262], [-1.5620, 47.2130], [-1.5530, 47.2060], [-1.5480, 47.2170], [-1.5800, 47.2090], [-1.5360, 47.2370], [-1.5650, 47.2290], [-1.5450, 47.2255], [-1.5900, 47.2230]],
};

describe.skipIf(!process.env.POLIS_LIVE)('the real services, directly and through the store', () => {
  it('gives the same for ten parcels', { timeout: 550_000 }, async () => {
    const city = process.env.POLIS_LIVE!;
    const dir = mkdtempSync(path.join(tmpdir(), 'polis-live-'));
    const store = new Store(dir);
    const broker = new Broker(store, overHttps());
    const real = globalThis.fetch;
    const calls = { direct: 0, store: 0 };
    let way: 'direct' | 'store' = 'direct';
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
      const url = realAddress(String(input))!;
      calls[way]++;
      if (way === 'store' && serviceOf(url, init?.method ?? 'GET')) {
        const r = await broker.ask({ url: url.href, body: init?.body as string | undefined });
        return new Response(r.body as BodyInit, { status: r.status, headers: { 'content-type': r.type } });
      }
      return real(url, { ...init, headers: { ...(init?.headers as object), 'user-agent': 'Polis (outil pedagogique)', ...(init?.body && url.hostname === 'apicarto.ign.fr' ? { 'content-type': 'application/json' } : {}) } });
    }) as typeof fetch;
    const { parcelAtPoint } = await import('../../src/data/apicarto');
    const { parisPlan } = await import('../../src/data/parisHeights');
    const { nantesPlan } = await import('../../src/data/nantesPlan');
    const { registerFor } = await import('../../src/data/trees/registers');
    const { fetchNeighbours } = await import('../../src/volume/site3d');
    const { nationalImages } = await import('../../src/volume/national');
    const { makeFrame, polygons } = await import('../../src/volume/frame');
    const { wfs } = await import('../../src/context/data');
    const { features } = await import('../../src/context/themes/risques/brgm');
    const { city: cityData } = await import('../../src/context/themes/risques/others');
    const { readZones } = await import('../../src/context/themes/environnement/noise');
    const { environmentAt } = await import('../../src/data/environment');
    const { centroid } = await import('../../src/data/geometry');
    const { transitStopsNear } = await import('../../src/data/transport');
    const cache = await import('../../src/data/cache');
    const out: string[] = [];
    const only = process.env.POLIS_ONLY ? new RegExp(process.env.POLIS_ONLY) : /./;
    for (const [lon, lat] of PARCELS[city]) {
      way = 'direct';
      const parcel = (await parcelAtPoint(lon, lat)) as ParcelFeature | null;
      if (!parcel) { out.push(`${lon},${lat} aucune parcelle`); continue; }
      const c = centroid(parcel.geometry as Geometry);
      const f = makeFrame(c[0], c[1]);
      const ring = polygons(parcel.geometry, f)[0].ring;
      const view = { x0: -400, y0: -400, x1: 400, y1: 400 };
      const [w, s] = f.toLonLat([-400, -400]);
      const [e, n] = f.toLonLat([400, 400]);
      const id = parcel.idu ?? parcel.id;
      const exact = async () => { const j = (await (await fetch(`/api/apicarto/api/cadastre/parcelle?geom=${encodeURIComponent(JSON.stringify({ type: 'Point', coordinates: [lon, lat] }))}`)).json()) as { features: { properties: { idu: string } }[] }; return j.features[0]?.properties.idu; };
      const box = JSON.stringify({ geom: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
      const jobs: [string, () => Promise<unknown>][] = [
        // One question where there were two: the same parcel, and the distance only when the point is on none.
        ['parcelle', async () => { cache.cacheDel(`parcel2:${lon.toFixed(6)},${lat.toFixed(6)}`); const p = await parcelAtPoint(lon, lat); const sure = await exact(); return sure ? [p, sure === p?.idu && p?.distanceM === undefined] : [p, p?.distanceM !== undefined]; }],
        ['zones', async () => ((await (await fetch('/api/apicarto/api/gpu/zone-urba', { method: 'POST', body: box })).json()) as { features: unknown[] }).features],
        ['air', async () => { cache.cacheDel(`air2:${c[0].toFixed(4)},${c[1].toFixed(4)}`); return (await environmentAt(c[0], c[1])).air; }],
        city === 'paris' ? ['plan', () => { cache.cacheDel(`paris-plan3:${/^751(\d\d)\d{3}([0-9A-Z]{2})(\d{4})$/.exec(id)!.slice(1).join('-')}`); return parisPlan(parcel); }] : ['plan', () => { cache.cacheDel(`nantes-plan3:${id}`); return nantesPlan(parcel); }],
        ['arbres', () => registerFor({ w, s, e, n })!.ask({ w, s, e, n })],
        ['voisins', () => fetchNeighbours(f, ring)],
        ['bâtiments', () => wfs('batiment', 'usage_1,hauteur', f, view)],
        ['rues', () => wfs('troncon_de_route', 'nature', f, view)],
        ['risques', () => features('risques', 'REMNAPPE', f, view)],
        ['sites', () => features('georisques_dl', 'etablissement_point', f, view)],
        ['relief', async () => { const at = nationalImages(c[0], c[1])!; return Promise.all(at.images.map(async (i) => Buffer.from(await (await fetch(i.url)).arrayBuffer()).toString('base64'))); }],
        ...(city === 'paris' ? [['caves', () => cityData('zones-de-caves-inondees-1910', f, view)], ['bruit', async () => readZones(await (await fetch(`https://ogc.geo-ide.developpement-durable.gouv.fr/wxs?map=/opt/data/stack/mapfiles/1.4/org_3954051/fr-120066022-orphan-63989501-bf01-4322-b948-5cd1b8b03e05.internet.map&${new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'ms:N_BRUIT_ZBR_INFRA_R_A_LD_S_075', SRSNAME: 'urn:ogc:def:crs:EPSG::4326', BBOX: `${s},${w},${n},${e},urn:ogc:def:crs:EPSG::4326` })}`)).text(), f, 'LD')]] as [string, () => Promise<unknown>][] : []),
        ['arrêts', () => { cache.cacheDel(`transit2:${c[0].toFixed(5)},${c[1].toFixed(5)},500`); return transitStopsNear(c[0], c[1]); }],
      ];
      for (const [name, job] of jobs.filter(([x]) => only.test(x))) {
        way = 'direct';
        const a = await job().catch((x: Error) => `ERREUR ${x.message}`);
        way = 'store';
        const b = await job().catch((x: Error) => `ERREUR ${x.message}`);
        const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
        const sorted = (v: unknown) => (Array.isArray(v) ? JSON.stringify(v.map((k) => JSON.stringify(k)).sort()) : JSON.stringify(v));
        const size = Array.isArray(a) ? a.length : '';
        out.push(`${id} ${name.padEnd(10)} ${x === y ? 'identique' : sorted(a) === sorted(b) ? 'IDENTIQUE, ORDRE DIFFÉRENT' : 'DIFFÉRENT'} ${size}/${Array.isArray(b) ? b.length : ''}${typeof a === 'string' ? ` direct: ${a}` : ''}${typeof b === 'string' ? ` réserve: ${b}` : ''}`);
        if (x !== y) writeFileSync(path.join(process.env.POLIS_OUT!, `diff-${id}-${name}.json`), JSON.stringify({ a, b }));
      }
    }
    globalThis.fetch = real;
    out.push(`questions: ${calls.direct} directes ; appels de la réserve: ${store.counts('2000').reduce((t, x) => t + x.calls, 0)}`, ...store.counts('2000').map((x) => `  ${x.service}: ${x.calls} faits, ${x.avoided} évités, ${(x.bytes / 1e6).toFixed(1)} Mo, ${x.failures} échecs`));
    writeFileSync(path.join(process.env.POLIS_OUT!, `live-${city}.txt`), out.join('\n'));
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
