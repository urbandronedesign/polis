import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { goodPart, realAddress, serviceOf } from '../../src/data/sources';
import { createGateway } from '../../src/data/gateway';
import { createApi } from '../api';
import { createLab } from '../lab';
import { KeyStore } from '../secrets';
import { Broker, Down, NotListed } from './broker';
import { meets, polygonOf } from './clip';
import { isPublic, publicLookup, type Net, type Received } from './net';
import { sourcesRoute } from './route';
import { cutGml, readWkt, squareOf, widen, indexBox } from './squares';
import { Store } from './store';

const DAY = 86_400_000;
let dir = '';
let t = Date.parse('2026-12-27T10:00:00Z');
let store: Store;
let asked: string[] = [];
let give: (url: URL, sent: Parameters<Net>[0], signal: AbortSignal) => Partial<Received> | Promise<Partial<Received>>;
const net: Net = async (sent, { signal }) => {
  asked.push(sent.url.href);
  return { status: 200, type: 'application/json', body: Buffer.alloc(0), ...(await give(sent.url, sent, signal)) };
};
const make = () => new Broker(store, net, () => t, async (ms) => { t += ms; });
const json = (v: unknown): Partial<Received> => ({ body: Buffer.from(JSON.stringify(v)) });
const RISKS = 'https://georisques.gouv.fr/api/v1/gaspar/risques?code_insee=75056';

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis-sources-'));
  t = Date.parse('2026-12-27T10:00:00Z');
  store = new Store(dir, 1e9, () => t);
  asked = [];
  give = () => json({ data: [{ n: asked.length }] });
});
afterEach(() => { try { store.close(); } catch { /* closed by the test */ } rmSync(dir, { recursive: true, force: true }); });

describe('the list of services', () => {
  it('knows the app’s own addresses, written directly or through the relay', () => {
    expect(serviceOf(realAddress('/api/georisques/api/v1/rga?latlon=2,48')!)?.id).toBe('georisques');
    expect(serviceOf(realAddress('/api/overpass-fallback/api/interpreter')!, 'POST')?.id).toBe('osm');
    expect(serviceOf(new URL('https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/les-arbres/records?limit=0'))?.id).toBe('paris');
  });
  it.each([
    'http://georisques.gouv.fr/api/v1/rga', 'https://georisques.gouv.fr.example.com/api/v1/rga', 'https://georisques.gouv.fr:8443/api/v1/rga', 'https://georisques.gouv.fr/admin',
    'https://user:pw@georisques.gouv.fr/api/v1/rga', 'https://georisques.gouv.fr/api/v1/rga?api_key=1', 'https://georisques.gouv.fr/api/v1/rga?access%5Ftoken=1', 'https://georisques.gouv.fr/api/v1/../../x',
    'https://127.0.0.1/', 'https://tile.googleapis.com/v1/3dtiles/root.json', 'https://api.cesium.com/v1/assets', 'https://assets.ion.cesium.com/x', 'https://api.anthropic.com/v1/messages', 'https://tile.openstreetmap.org/1/1/1.png',
    'https://data.geopf.fr/wmts?SERVICE=WMTS', 'https://data.geopf.fr/wfs/ows?TYPENAMES=other:x', 'https://www.insee.fr/fr/statistiques/fichier/8217525/BPE25.zip', 'file:///etc/passwd',
  ])('refuses %s', async (url) => {
    await expect(make().ask({ url })).rejects.toBeInstanceOf(NotListed);
    expect(asked).toEqual([]);
  });
  it('refuses a body where only a question is expected, and other languages than Overpass’s', async () => {
    await expect(make().ask({ url: RISKS, body: 'x' })).rejects.toBeInstanceOf(NotListed);
    await expect(make().ask({ url: 'https://overpass-api.de/api/interpreter', body: '[out:csv];node(1);out;' })).rejects.toBeInstanceOf(NotListed);
  });
  it('tells private addresses from public ones', () => {
    for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:a00:1', '64:ff9b::a00:1', '2002:a00:1::', 'x']) expect([ip, isPublic(ip)]).toEqual([ip, false]);
    for (const ip of ['185.11.8.20', '2a01:cb00::1', '::ffff:185.11.8.20']) expect([ip, isPublic(ip)]).toEqual([ip, true]);
  });
  it('gives no address at all when a public name leads to a private one', async () => {
    const found = (list: string[]) => new Promise((done) => publicLookup(((_n: string, _o: object, cb: (e: null, a: object[]) => void) => cb(null, list.map((address) => ({ address, family: 4 })))) as never)('x', {}, (e, a) => done(e ? 'refusé' : a)));
    expect(await found(['185.11.8.20', '10.0.0.1'])).toBe('refusé');
    expect(await found(['185.11.8.20'])).toBe('185.11.8.20');
  });
});

describe('keeping answers', () => {
  it('asks for the place alone when the exports of a portal fall silent, as in Paris on 28 December 2026', async () => {
    const url = (x: number) => `https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/plub_hauteur/records?${new URLSearchParams({ where: `intersects(geo_shape, geom'POLYGON((${x} 48.857,${x + 0.0002} 48.857,${x + 0.0002} 48.8572,${x} 48.857))')`, select: 'hauteur,geo_shape', limit: '100' })}`;
    const small = { total_count: 1, results: [{ hauteur: 25 }] };
    let silent = true;
    give = (u, _sent, signal) => !u.pathname.includes('/exports/') ? json(small)
      : silent ? new Promise((_, fail) => { signal.addEventListener('abort', () => fail(signal.reason as Error)); }) : json([]);
    const b = new Broker(store, net, () => t, async (ms) => { t += ms; }, 30);
    const exportsAsked = () => asked.filter((a) => a.includes('/exports/')).length;
    // More questions than turns at the portal: none may stay in line behind the silent ones.
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => b.ask({ url: url(2.3 + i / 50) })));
    for (const r of all) expect([r.status, JSON.parse(r.body.toString())]).toEqual([200, small]);
    const before = exportsAsked();
    await b.ask({ url: url(2.38) });
    expect(exportsAsked()).toBe(before); // left alone for a while
    silent = false;
    t += 6 * 60_000;
    expect(JSON.parse((await b.ask({ url: url(2.39) })).body.toString())).toEqual({ total_count: 0, results: [] });
    expect(exportsAsked()).toBe(before + 1);
  });
  it('gives the old square with its date when both entrances are silent, and stops when the page leaves', async () => {
    const url = `https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/plub_hauteur/records?${new URLSearchParams({ where: "intersects(geo_shape, geom'POLYGON((2.38 48.857,2.3802 48.857,2.3802 48.8572,2.38 48.857))')", select: 'hauteur,geo_shape', limit: '100' })}`;
    give = () => json([]);
    const b = new Broker(store, net, () => t, async (ms) => { t += ms; }, 30);
    const at = t;
    expect((await b.ask({ url })).state).toBe('new');
    t += 40 * DAY;
    give = () => { throw new Error('coupé'); };
    expect(await b.ask({ url })).toMatchObject({ state: 'old', at });
    const gone = new AbortController();
    give = (_u, _s, signal) => new Promise((_, fail) => { signal.addEventListener('abort', () => fail(signal.reason as Error)); gone.abort(new Error('page partie')); });
    await expect(b.ask({ url: url.replace('48.8572', '48.8573').replace(/2\.38/g, '2.31') }, { signal: gone.signal })).rejects.toThrow('page partie');
  });
  it('asks once, keeps it across restarts, asks again when it is too old', async () => {
    const a = await make().ask({ url: RISKS });
    expect([a.state, asked.length]).toEqual(['new', 1]);
    store.close();
    store = new Store(dir, 1e9, () => t);
    const b = await make().ask({ url: RISKS });
    expect([b.state, b.body.toString(), asked.length]).toEqual(['kept', a.body.toString(), 1]);
    t += 31 * DAY;
    expect((await make().ask({ url: RISKS })).state).toBe('new');
    expect(asked.length).toBe(2);
  });
  it('ten people asking together make one call', async () => {
    let open = () => {};
    const wait = new Promise<void>((r) => { open = r; });
    give = async () => { await wait; return json({ data: [1] }); };
    const b = make();
    const all = Array.from({ length: 10 }, () => b.ask({ url: RISKS }));
    open();
    expect((await Promise.all(all)).every((r) => r.body.toString() === '{"data":[1]}')).toBe(true);
    expect(asked.length).toBe(1);
    expect(store.counts('2026-12-27')).toEqual([{ service: 'georisques', calls: 1, avoided: 9, bytes: 12, failures: 0 }]);
  });
  it('one who gives up does not stop the others; the last one does', async () => {
    let stopped = 0;
    let open = () => {};
    const wait = new Promise<void>((r) => { open = r; });
    give = async (_u, _s, signal) => { signal.addEventListener('abort', () => stopped++); await Promise.race([wait, new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))]); return json({ data: [1] }); };
    const b = make();
    const [x, y] = [new AbortController(), new AbortController()];
    const [p, q] = [b.ask({ url: RISKS }, { signal: x.signal }), b.ask({ url: RISKS }, { signal: y.signal })];
    await new Promise((r) => setTimeout(r, 5));
    x.abort();
    await expect(p).rejects.toThrow();
    expect(stopped).toBe(0);
    y.abort();
    await expect(q).rejects.toThrow();
    expect(stopped).toBe(1);
    // Asked again at once: a new call, not the dead one, and no memory of a failure.
    const again = b.ask({ url: RISKS });
    open();
    expect((await again).state).toBe('new');
    expect(asked.length).toBe(2);
  });
  it('asks whether it has changed, when the service can say so', async () => {
    const url = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/REF_STATION/FICHECLIM_75114001.data';
    give = (_u, s) => (s.etag === '"a"' ? { status: 304, type: '' } : { type: 'text/plain', body: Buffer.from('Statistiques'), etag: '"a"' });
    await make().ask({ url });
    t += 31 * DAY;
    const r = await make().ask({ url });
    expect([r.state, r.body.toString(), asked.length]).toEqual(['new', 'Statistiques', 2]);
    expect((await make().ask({ url })).state).toBe('kept');
  });
  it('asks again on demand, but not for what is minutes old', async () => {
    const b = make();
    await b.ask({ url: RISKS });
    t += 60_000;
    expect((await b.ask({ url: RISKS }, { fresh: t })).state).toBe('kept');
    t += 3_600_000;
    expect((await b.ask({ url: RISKS }, { fresh: t })).state).toBe('new');
  });
  it('writes down no typed address', async () => {
    give = () => json({ features: [] });
    await make().ask({ url: 'https://data.geopf.fr/geocodage/search?q=93%20rue%20Sedaine' });
    store.close();
    expect(readdirSync(dir).some((f) => f.startsWith('sources.sqlite'))).toBe(true);
    const raw = process.getBuiltinModule('node:fs').readFileSync(path.join(dir, 'sources.sqlite')).toString('latin1');
    expect(raw).not.toContain('Sedaine');
    store = new Store(dir, 1e9, () => t);
  });
});

describe('failures', () => {
  const broken: [string, Partial<Received>][] = [
    ['a web page with a success code', { type: 'text/html', body: Buffer.from('<html>fermé</html>') }],
    ['a web page that says it is data', { body: Buffer.from('<html>fermé</html>') }],
    ['half an answer', { body: Buffer.from('{"data":[1,') }],
    ['nothing at all', { body: Buffer.alloc(0) }],
    ['an error object', json({ message: 'non' })],
    ['HTTP 500', { status: 500, ...json({ data: [] }) }],
  ];
  it.each(broken)('%s is never kept', async (_, answer) => {
    give = () => answer;
    const b = make();
    const r = await b.ask({ url: RISKS });
    expect(r.state).toBe('passed');
    expect(r.type).not.toContain('html');
    give = () => json({ data: ['bien'] });
    t += 20_000;
    expect((await b.ask({ url: RISKS })).body.toString()).toBe('{"data":["bien"]}');
  });
  it('then gives the last good answer with its date, and does not make it young again', async () => {
    const b = make();
    await b.ask({ url: RISKS });
    const day = t;
    t += 40 * DAY;
    give = () => { throw Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }); };
    const r = await b.ask({ url: RISKS });
    expect([r.state, r.at]).toEqual(['old', day]);
    t += 60_000;
    give = () => json({ data: ['neuf'] });
    expect((await b.ask({ url: RISKS })).state).toBe('new');
  });
  it('is said when there is nothing older', async () => {
    give = () => { throw new Error('le service renvoie ailleurs : sans doute fermé'); };
    await expect(make().ask({ url: RISKS })).rejects.toBeInstanceOf(Down);
    expect(store.usage().answers).toBe(0);
  });
  it('waits as long as the service asks, then no longer than a person would', async () => {
    let n = 0;
    give = () => (++n < 3 ? { status: 429, wait: 5 } : json({ data: [1] }));
    const from = t;
    expect((await make().ask({ url: RISKS })).state).toBe('new');
    expect(t - from).toBe(10_000);
    // An hour: nobody waits, and the service is left alone, whatever is asked of it.
    n = 0;
    give = () => { n++; return { status: 429, wait: 3600 }; };
    const b = make();
    const other = 'https://georisques.gouv.fr/api/v1/rga?latlon=2,48';
    expect((await b.ask({ url: other })).status).toBe(429);
    await expect(b.ask({ url: `${other}1` })).rejects.toThrow('demande d’attendre');
    expect(n).toBe(1);
  });
  it('turns to the other server of the same data, and keeps one answer for both', async () => {
    give = (u) => (u.hostname === 'overpass-api.de' ? { ...json({ elements: [], remark: 'runtime error: timeout' }) } : json({ elements: [{ id: 1 }] }));
    const b = make();
    const body = '[out:json][timeout:9];way(1);out;';
    const r = await b.ask({ url: 'https://overpass-api.de/api/interpreter', body });
    expect(r.body.toString()).toContain('"id":1');
    expect((await b.ask({ url: 'https://overpass.kumi.systems/api/interpreter', body })).state).toBe('kept');
    // The one that answered is asked first from now on.
    asked = [];
    await b.ask({ url: 'https://overpass-api.de/api/interpreter', body: '[out:json][timeout:9];way(2);out;' });
    expect(asked).toEqual(['https://overpass.kumi.systems/api/interpreter']);
  });
  it('never has more requests open than allowed, and lets the parcel pass first', async () => {
    let [now, most] = [0, 0];
    const order: string[] = [];
    give = async (u) => { most = Math.max(most, ++now); order.push(u.pathname); await new Promise((r) => setTimeout(r, 3)); now--; return json({ features: [], geometry: {} }); };
    const b = make();
    const walk = (i: number) => `https://data.geopf.fr/navigation/isochrone?n=${i}`;
    await Promise.all([...Array.from({ length: 12 }, (_, i) => b.ask({ url: walk(i) })), b.ask({ url: 'https://data.geopf.fr/geocodage/search?q=a' })]);
    expect(most).toBeLessThanOrEqual(6);
    expect(order.indexOf('/geocodage/search')).toBeLessThan(6);
  });
  it('the BRGM’s empty text is "nothing" only when its XML confirms it', async () => {
    const url = 'https://mapsref.brgm.fr/wxs/georisques/risques?SERVICE=WFS&REQUEST=GetFeature&TYPENAMES=ms:X&OUTPUTFORMAT=application%2Fjson';
    let xml = '<wfs:FeatureCollection numberReturned="0"></wfs:FeatureCollection>';
    give = (u) => (u.searchParams.has('OUTPUTFORMAT') ? { type: 'application/json', body: Buffer.alloc(0) } : { type: 'text/xml', body: Buffer.from(xml) });
    const r = await make().ask({ url });
    expect([r.state, r.body.toString()]).toEqual(['new', '{"type":"FeatureCollection","features":[]}']);
    xml = '<wfs:FeatureCollection numberReturned="1"></wfs:FeatureCollection>';
    expect((await make().ask({ url: `${url}&a=1` })).state).toBe('passed');
  });
});

describe('OpenStreetMap on a bad evening', () => {
  const url = 'https://overpass-api.de/api/interpreter';
  const ask = (b: Broker, k: number) => b.ask({ url, body: `[out:json][timeout:25];way(${k});out;` });
  it('gives the last good answer with its date, and leaves the servers alone', async () => {
    give = () => json({ elements: [1] });
    const b = make();
    const day = t;
    await ask(b, 1);
    t += 8 * DAY;
    give = () => ({ status: 504, type: 'text/html', body: Buffer.from('x') });
    asked = [];
    const old = await ask(b, 1);
    expect([old.state, old.at, old.body.toString()]).toEqual(['old', day, '{"elements":[1]}']);
    await expect(ask(b, 2)).resolves.toMatchObject({ state: 'passed', status: 504 });
    expect(asked.length).toBe(4);
    // Both servers rest: nothing leaves, whatever is asked; the older answer still comes.
    for (let k = 1; k < 9; k++) await ask(b, k).then((r) => expect(r.state).toBe('old'), (e: Error) => expect(e.message).toMatch(/nouvel essai dans 1 min/));
    expect(asked.length).toBe(4);
    // A minute later each is tried once, then rests for two.
    t += 61_000;
    await ask(b, 20).catch(() => {});
    expect(asked.length).toBe(6);
    t += 61_000;
    await expect(ask(b, 21)).rejects.toThrow('nouvel essai');
    expect(asked.length).toBe(6);
    // Back: asked again at once, and forgotten.
    t += 61_000;
    give = () => json({ elements: [2] });
    expect((await ask(b, 1)).state).toBe('new');
    expect((await ask(b, 22)).state).toBe('new');
  });
});

describe('the store on the disk', () => {
  const about = { service: 'x', url: '', licence: '' };
  const big = (n: number) => ({ type: 'image/png', body: Buffer.alloc(300_000, n), expiresAt: 0 });
  it('stays under its limit: what was not used for longest goes first', () => {
    store.close();
    store = new Store(path.join(dir, 'b'), 1_000_000, () => t);
    for (let i = 0; i < 6; i++) { t += 1000; store.put(`k${i}`, about, big(i)); if (i > 0) store.get('k0'); }
    expect(store.usage().bytes).toBeLessThanOrEqual(1_000_000);
    expect(store.get('k0')).toBeDefined();
    expect(store.get('k1')).toBeUndefined();
  });
  it('does not give what the disk has changed', () => {
    const a = store.put('k', about, big(1));
    writeFileSync(path.join(dir, 'bodies', a.sha256.slice(0, 2), a.sha256), 'abîmé');
    expect(store.get('k')).toBeUndefined();
    store.put('k', about, big(1));
    expect(store.get('k')?.body.equals(big(1).body)).toBe(true);
  });
  it('clears away files that nothing names, but not young ones', () => {
    const a = store.put('k', about, big(1));
    const at = path.join(dir, 'bodies', a.sha256.slice(0, 2));
    writeFileSync(path.join(at, 'vieux'), 'x');
    writeFileSync(path.join(at, 'jeune.part'), 'x');
    t = Date.now();
    utimesSync(path.join(at, 'vieux'), new Date(t - DAY), new Date(t - DAY));
    store.clean();
    expect(readdirSync(at).sort()).toEqual([a.sha256, 'jeune.part'].sort());
  });
  it('begins again when its file is damaged', () => {
    store.close();
    for (const f of readdirSync(dir)) if (f.startsWith('sources.sqlite')) rmSync(path.join(dir, f));
    writeFileSync(path.join(dir, 'sources.sqlite'), 'ceci n’est pas une base de données, et c’est assez long pour le voir'.repeat(20));
    store = new Store(dir, 1e9, () => t);
    expect(store.usage().answers).toBe(0);
  });
  it('serves two Polis of one computer', async () => {
    const other = new Store(dir, 1e9, () => t);
    await make().ask({ url: RISKS });
    expect((await new Broker(other, net, () => t).ask({ url: RISKS })).state).toBe('kept');
    other.close();
  });
  it('still answers when nothing can be written', async () => {
    const b = make();
    store.close();
    expect((await b.ask({ url: RISKS })).state).toBe('new');
    store = new Store(dir, 1e9, () => t);
  });
});

describe('reading a file by parts', () => {
  const url = 'https://static.data.gouv.fr/resources/revenus-pauvrete-et-niveau-de-vie-donnees/20260309-120901/carreaux-200m-met-3035-2021.parquet';
  it('takes parts of a fair size only', () => {
    expect(['bytes=0-99', 'bytes=-8'].map((r) => goodPart(r, 100))).toEqual([true, true]);
    expect(['bytes=0-100', 'bytes=0-', 'bytes=5-2', 'bytes=0-9,20-29', 'bytes=-', 'items=0-1', 'bytes=-101'].map((r) => goodPart(r, 100))).toEqual(Array(7).fill(false));
  });
  it('keeps each part, never the whole file, and refuses parts elsewhere', async () => {
    give = (_u, s) => (s.range ? { status: 206, type: 'application/octet-stream', body: Buffer.from(s.range), contentRange: 'bytes 0-9/95' } : { type: 'application/octet-stream', body: Buffer.alloc(9) });
    const b = make();
    const a = await b.ask({ url, range: 'bytes=0-9' });
    expect([a.status, a.contentRange, (await b.ask({ url, range: 'bytes=0-9' })).state, (await b.ask({ url, range: 'bytes=10-19' })).state]).toEqual([206, 'bytes 0-9/95', 'kept', 'new']);
    await expect(b.ask({ url })).rejects.toBeInstanceOf(NotListed);
    await expect(b.ask({ url, range: 'bytes=0-9000000000' })).rejects.toBeInstanceOf(NotListed);
    await expect(b.ask({ url: RISKS, range: 'bytes=0-9' })).rejects.toBeInstanceOf(NotListed);
  });
  it('a server that ignores the part asked for is not believed', async () => {
    give = () => ({ status: 200, type: 'application/octet-stream', body: Buffer.alloc(95) });
    expect((await make().ask({ url, range: 'bytes=0-9' })).state).toBe('passed');
    expect(store.usage().answers).toBe(0);
  });
});

describe('weather by station', () => {
  it('downloads the file of the département once, and gives one station', async () => {
    const url = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/HOR/H_75_previous-2020-2024.csv.gz';
    const file = ['NUM_POSTE;T', '75114001;1', '75107005;2', '75114001;3', ''].join('\n');
    give = () => ({ type: 'application/gzip', body: gzipSync(file) });
    const b = make();
    const [x, y] = await Promise.all([b.ask({ url: `${url}#75114001` }), b.ask({ url: `${url}#75107005` })]);
    expect(gunzipSync(x.body).toString()).toBe('NUM_POSTE;T\n75114001;1\n75114001;3\n');
    expect(gunzipSync(y.body).toString()).toBe('NUM_POSTE;T\n75107005;2\n');
    expect(gunzipSync((await b.ask({ url })).body).toString()).toBe(file);
    expect((await b.ask({ url: `${url}#75114001` })).state).toBe('kept');
    expect(asked).toEqual([url]);
  });
});

describe('squares of ground', () => {
  const at = (lon: number, lat: number, m = 0.0002) => ({ w: lon - m, s: lat - m, e: lon + m, n: lat + m });
  it('hold what was asked, and are shared by neighbours', () => {
    for (let i = 0; i < 300; i++) {
      const b = at(2.25 + i * 0.0007, 48.82 + i * 0.0002, 0.0001 + (i % 7) * 0.0011);
      const s = squareOf(b, 250);
      expect(s!.w <= b.w && s!.s <= b.s && s!.e >= b.e && s!.n >= b.n).toBe(true);
    }
    // 30 m further along the street: the same square three times out of four at least.
    const same = Array.from({ length: 200 }, (_, i) => JSON.stringify(squareOf(at(2.3 + i * 0.0005, 48.85), 250)) === JSON.stringify(squareOf(at(2.3004 + i * 0.0005, 48.85), 250)));
    expect(same.filter(Boolean).length).toBeGreaterThan(150);
  });
  it('the city’s plan: same rows and same form as the direct answer', async () => {
    const near = { type: 'Polygon', coordinates: [[[2.379, 48.859], [2.3795, 48.859], [2.3795, 48.8595], [2.379, 48.8595], [2.379, 48.859]]] };
    const far = { type: 'Polygon', coordinates: [[[2.381, 48.859], [2.382, 48.859], [2.382, 48.8595], [2.381, 48.859]]] };
    give = () => json([{ hauteur: 25, geo_shape: { type: 'Feature', geometry: near } }, { hauteur: 31, geo_shape: { type: 'Feature', geometry: far } }]);
    const b = make();
    const url = (x: number) => `https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/plub_hauteur/records?${new URLSearchParams({ where: `intersects(geo_shape, geom'POLYGON((${x} 48.8591,${x + 0.0001} 48.8591,${x + 0.0001} 48.8592,${x} 48.8591))')`, select: 'hauteur,geo_shape', limit: '100' })}`;
    expect(JSON.parse((await b.ask({ url: url(2.3791) })).body.toString())).toEqual({ total_count: 1, results: [{ hauteur: 25, geo_shape: { type: 'Feature', geometry: near } }] });
    const second = await b.ask({ url: url(2.3793) });
    expect([second.state, asked.length, asked[0].includes('/exports/json')]).toEqual(['kept', 1, true]);
  });
  it('the filets of a parcel come from its section, without a field the page did not ask for', async () => {
    give = () => json([{ haut: 'x', c_asp: '11-BL-0057' }, { haut: 'y', c_asp: '11-BL-0058' }]);
    const r = await make().ask({ url: `https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/plub_filet/records?${new URLSearchParams({ where: 'c_asp="11-BL-0057"', select: 'haut', limit: '100' })}` });
    expect(JSON.parse(r.body.toString())).toEqual({ total_count: 1, results: [{ haut: 'x' }] });
    expect(new URL(asked[0]).searchParams.get('where')).toBe('startswith(c_asp,"11-BL-")');
  });
  it('what it does not know how to widen is asked as it is', () => {
    const q = (u: string, body?: string) => widen({ url: new URL(u), body });
    expect(q('https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/x/records?where=a%3D1')).toBeNull();
    expect(q('https://data.nantesmetropole.fr/api/explore/v2.1/catalog/datasets/x/records?where=intersects(geo_shape%2C%20geom%27POLYGON((1%202%2C2%202%2C2%203%2C1%202))%27)&select=libelle')).toBeNull();
    expect(q('https://overpass-api.de/api/interpreter', '[out:json][timeout:9][bbox:1,2,3,4];way[highway];out ids;')).toBeNull();
    expect(q('https://data.geopf.fr/wfs/ows?REQUEST=GetFeature&CQL_FILTER=a')).toBeNull();
  });
  it('does not guess when the square’s answer is not whole', async () => {
    const f = (x: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, 48.859] }, properties: {} });
    const url = `https://data.geopf.fr/wfs/ows?${new URLSearchParams({ REQUEST: 'GetFeature', TYPENAMES: 'BDTOPO_V3:batiment', OUTPUTFORMAT: 'application/json', COUNT: '3000', BBOX: '48.858,2.378,48.860,2.380,urn:ogc:def:crs:EPSG::4326' })}`;
    give = () => json({ type: 'FeatureCollection', numberMatched: asked.length > 1 ? 1 : 9000, features: [f(2.379)] });
    const r = await make().ask({ url });
    expect([asked.length, asked[1], JSON.parse(r.body.toString()).numberMatched]).toEqual([2, new URL(url).href, 1]);
  });
  it('tries a failing service once more, never with the other question', async () => {
    give = () => ({ status: 500, type: 'text/plain', body: Buffer.from('x') });
    await expect(make().ask({ url: 'https://data.geopf.fr/wfs/ows?REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&BBOX=48.858,2.378,48.860,2.380,urn:ogc:def:crs:EPSG::4326' })).rejects.toThrow('HTTP 500');
    expect([asked.length, new Set(asked).size]).toEqual([2, 1]);
  });
  it('parks and cycle tracks: one question for a street, cut back to what each house asked', async () => {
    const line = (lon: number, lat: number) => [{ lat, lon }, { lat, lon: lon + 0.0002 }];
    const elements = [
      { type: 'way', id: 1, geometry: line(2.379, 48.859) }, { type: 'way', id: 2, geometry: line(2.3838, 48.859) },
      // Goes right through the box without a corner in it.
      { type: 'way', id: 3, geometry: [{ lat: 48.859, lon: 2.36 }, { lat: 48.859, lon: 2.4 }] },
      { type: 'relation', id: 4, members: [{ type: 'way', geometry: line(2.5, 48.9) }, { type: 'way', geometry: line(2.3785, 48.8595) }] },
      { type: 'relation', id: 5, members: [{ type: 'way', geometry: line(2.5, 48.9) }] }, { type: 'node', id: 6, lat: 48.859, lon: 2.3791 },
    ];
    give = () => json({ elements });
    const b = make();
    const box = (d: number) => `48.857,${2.377 + d},48.861,${2.381 + d}`;
    const ask = async (body: string) => (JSON.parse((await b.ask({ url: 'https://overpass-api.de/api/interpreter', body })).body.toString()) as { elements: { id: number }[] }).elements.map((e) => e.id);
    const greens = (d: number) => `[out:json][timeout:80][bbox:${box(d)}];\n(wr[leisure~"^(park|garden)$"];\nwr[amenity=grave_yard];node[natural=tree];);\nout meta geom;`;
    expect(await ask(greens(0))).toEqual([1, 3, 4, 6]);
    expect(await ask(greens(0.0001))).toEqual([1, 3, 4, 6]);
    expect(asked.length).toBe(1);
    await ask(`[out:json][timeout:90];(way[highway=cycleway](${box(0)});way[highway][~"^cycleway(:left|:right)?$"~"."](${box(0)}););out tags geom;`);
    expect(asked.length).toBe(2);
    // Two boxes, or routes with their members: asked as they are.
    for (const body of [`[out:json][timeout:9];way[a](1,2,3,4);way[b](1,2,3,5);out geom;`, `[out:json][timeout:9];rel[type=route](1,2,3,4)->.r;node(r.r);out geom;`]) expect(widen({ url: new URL('https://overpass-api.de/api/interpreter'), body })).toBeNull();
  });
  it('buildings: one answer for the map and for the 3D view, each with its own fields', async () => {
    const properties = { cleabs: 'B1', usage_1: 'Résidentiel', hauteur: 12, altitude_minimale_sol: 40, materiaux_de_la_toiture: null, nombre_d_etages: 4 };
    give = () => json({ type: 'FeatureCollection', numberMatched: 1, features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [2.379, 48.859] }, properties }] });
    const at = (m: number, names: string, more = '') => `https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=3000${more}&PROPERTYNAME=${names}&BBOX=${48.859 - m},${2.379 - 1.5 * m},${48.859 + m},${2.379 + 1.5 * m},urn:ogc:def:crs:EPSG::4326`;
    const b = make();
    const read = async (url: string) => (JSON.parse((await b.ask({ url })).body.toString()) as { features: { properties: object }[] }).features[0].properties;
    expect(await read(at(0.0036, 'cleabs,usage_1,geometrie', '&SORTBY=cleabs&STARTINDEX=0'))).toEqual({ cleabs: 'B1', usage_1: 'Résidentiel' });
    expect(await read(at(0.0018, 'cleabs,hauteur,geometrie'))).toEqual({ cleabs: 'B1', hauteur: 12 });
    expect(asked.length).toBe(1);
  });
  it('two houses on either side of a limit share a square, when it holds both', async () => {
    const cell = 250 / 111_320;
    const line = Math.floor(48.8592 / cell) * cell;
    const objects = Array.from({ length: 60 }, (_, i) => ({ type: 'Feature', id: String(i), geometry: { type: 'Point', coordinates: [2.379, line + (i - 30.4) * 1e-4] } }));
    give = (u) => {
      const [so, , no] = u.searchParams.get('BBOX')!.split(',').map(Number);
      const features = objects.filter((o) => o.geometry.coordinates[1] >= so && o.geometry.coordinates[1] <= no);
      return json({ type: 'FeatureCollection', features, numberMatched: features.length });
    };
    const at = (lat: number) => `https://data.geopf.fr/wfs/ows?REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&COUNT=5000&BBOX=${lat - 0.0018},2.3763,${lat + 0.0018},2.3817,urn:ogc:def:crs:EPSG::4326`;
    const b = make();
    const ids = async (lat: number) => (JSON.parse((await b.ask({ url: at(lat) })).body.toString()) as { features: { id: string }[] }).features.map((f) => f.id);
    const inside = (lat: number) => objects.filter((o) => Math.abs(o.geometry.coordinates[1] - lat) <= 0.0018).map((o) => o.id);
    expect(await ids(line + 0.0001)).toEqual(inside(line + 0.0001));
    expect(await ids(line - 0.0001)).toEqual(inside(line - 0.0001));
    expect(asked.length).toBe(1);
    // Too far for it: a square of its own, and still the right objects.
    expect(await ids(line - 0.0012)).toEqual(inside(line - 0.0012));
    expect(asked.length).toBe(2);
  });
  it('heights: the part of a larger image, cell for cell', async () => {
    const url = (x: number) => `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({ LAYERS: 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93', CRS: 'EPSG:2154', WIDTH: '40', HEIGHT: '40', FORMAT: 'image/x-bil;bits=32', BBOX: [x - 0.25, 6800000 - 0.25, x + 19.75, 6800000 + 19.75].join(',') })}`;
    // Each cell says where it is: any slip would show.
    give = (u) => {
      const [w, h] = [Number(u.searchParams.get('WIDTH')), Number(u.searchParams.get('HEIGHT'))];
      const [x0, , , y1] = u.searchParams.get('BBOX')!.split(',').map(Number);
      const b = Buffer.alloc(w * h * 4);
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) b.writeFloatLE(((x0 + c / 2) % 1000) + ((y1 - r / 2) % 1000) * 4, (r * w + c) * 4);
      return { type: 'image/x-bil;bits=32', body: b };
    };
    const b = make();
    for (const x of [652000, 652035, 652105]) {
      const got = await b.ask({ url: url(x) });
      const alone = await give(new URL(url(x)), { url: new URL(url(x)) }, new AbortController().signal);
      expect(got.body.equals(alone.body!)).toBe(true);
    }
    expect(asked.length).toBe(1);
  });
  it('soil: the north edge stays where the 5 m grid has it, or the service reads other heights', async () => {
    give = (u) => ({ type: 'image/x-bil;bits=32', body: Buffer.alloc(Number(u.searchParams.get('WIDTH')) ** 2 * 4) });
    const at = (x: number, y: number) => [x - 1.25, y - 1.25, x + 481.25, y + 481.25];
    for (const [x, y] of [[652000, 6800000], [355115, 6689345]]) {
      asked.length = 0;
      const url = `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({ LAYERS: 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93', CRS: 'EPSG:2154', WIDTH: '193', HEIGHT: '193', FORMAT: 'image/x-bil;bits=32', BBOX: at(x, y).join(',') })}`;
      expect((await make().ask({ url })).body.length).toBe(193 * 193 * 4);
      expect(asked.length).toBe(1);
      const got = new URL(asked[0]).searchParams.get('BBOX')!.split(',').map(Number);
      expect([got[0] % 5, got[3] % 5]).toEqual([at(x, y)[0] % 5, at(x, y)[3] % 5]);
    }
  });
  it('buildings: the box is compared as the index keeps it, a little wider', () => {
    const b = { w: 2.3790241, s: 48.8590143, e: 2.3790242, n: 48.8590144 };
    const k = indexBox(b);
    expect([k.w <= b.w, k.s <= b.s, k.e >= b.e, k.n >= b.n, k.n - k.s < 1e-5, Math.fround(k.n) === k.n]).toEqual([true, true, true, true, true, true]);
    expect(indexBox({ w: -1.5570001, s: 47, e: -1.557, n: 47 })).toMatchObject({ s: 47, n: 47 });
    const west = indexBox({ w: -1.5570001, s: 47, e: -1.557, n: 47 });
    expect(west.w <= -1.5570001 && west.e >= -1.557).toBe(true);
  });
  it('one slip of a service is not told to anybody', async () => {
    let n = 0;
    give = () => (n++ ? json({ features: [] }) : { status: 500, type: 'text/plain', body: Buffer.from('x') });
    const r = await make().ask({ url: 'https://apicarto.ign.fr/api/gpu/zone-urba', body: '{"geom":{}}' });
    expect([r.status, r.state, asked.length]).toEqual([200, 'new', 2]);
  });
  it('noise zones: counts follow the cut, and a doubt gives nothing', () => {
    const member = (x: number) => `<wfs:member><a><gml:Polygon><gml:posList>48 ${x} 48 ${x + 1} 49 ${x + 1} 48 ${x}</gml:posList></gml:Polygon></a></wfs:member>`;
    const gml = `<wfs:FeatureCollection numberMatched="2" numberReturned="2">${member(1)}${member(5)}</wfs:FeatureCollection>`;
    const cut = cutGml(gml, polygonOf({ w: 0, s: 47, e: 1.5, n: 50 }))!.toString();
    expect(cut).toBe(`<wfs:FeatureCollection numberMatched="1" numberReturned="1">${member(1)}</wfs:FeatureCollection>`);
    expect(cutGml(gml.replace('numberMatched="2"', 'numberMatched="3"'), polygonOf({ w: 0, s: 47, e: 9, n: 50 }))).toBeNull();
  });
  it('shapes that touch, hold or are held all meet; a courtyard does not', () => {
    const box = polygonOf({ w: 0, s: 0, e: 1, n: 1 });
    const ring = (a: number, b: number) => [[a, a], [b, a], [b, b], [a, b], [a, a]];
    expect([meets(polygonOf({ w: 1, s: 0, e: 2, n: 1 }), box), meets(polygonOf({ w: -5, s: -5, e: 5, n: 5 }), box), meets(polygonOf({ w: 0.4, s: 0.4, e: 0.5, n: 0.5 }), box), meets({ type: 'LineString', coordinates: [[-1, 0.5], [2, 0.5]] }, box)]).toEqual([true, true, true, true]);
    expect([meets(polygonOf({ w: 1.01, s: 0, e: 2, n: 1 }), box), meets({ type: 'Polygon', coordinates: [ring(-5, 5), ring(-1, 2)] }, box)]).toEqual([false, false]);
    expect(readWkt('MULTIPOLYGON(((1 2,3 4.5,1 2)))')).toEqual({ type: 'MultiPolygon', coordinates: [[[[1, 2], [3, 4.5], [1, 2]]]] });
  });
});

describe('from the page to the service', () => {
  let server: http.Server;
  let base = '';
  let relayed: string[] = [];
  const start = async (broker: () => Broker) => {
    const route = sourcesRoute(broker);
    server = http.createServer((req, res) => { if (req.url!.startsWith('/api/sources')) void route(req.url!.slice('/api/sources'.length), req, res); else { res.statusCode = 200; res.end('{}'); } });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    const real: typeof fetch = (input, init) => { const u = new URL(String(input), base); if (u.origin !== new URL(base).origin || !u.pathname.startsWith('/api/sources')) relayed.push(u.href); return u.origin === new URL(base).origin ? fetch(u, init) : Promise.resolve(new Response('direct')); };
    return createGateway({ real, page: base });
  };
  beforeEach(() => { relayed = []; });
  afterEach(() => { server.closeAllConnections(); server.close(); });

  it('several questions share one connection, each with its own answer', async () => {
    t = Date.now(); // the route counts by the real day
    give = async (u) => { await new Promise((r) => setTimeout(r, u.search.includes('=1') ? 20 : 1)); return json({ data: [u.search] }); };
    const g = await start(() => make());
    let n = 0;
    server.on('request', () => n++);
    const all = await Promise.all([1, 2, 3].map(async (i) => (await g.fetch(`/api/georisques/api/v1/rga?latlon=${i}`)).json() as Promise<{ data: string[] }>));
    expect(all.map((a) => a.data[0])).toEqual(['?latlon=1', '?latlon=2', '?latlon=3']);
    expect([n, relayed]).toEqual([1, []]);
    const calls = await g.calls();
    expect(calls!.today).toMatchObject([{ service: 'georisques', name: 'Géorisques', calls: 3, avoided: 0 }]);
  });
  it('works as before without a store, and leaves other addresses alone', async () => {
    const g = await start(() => { throw new Error('dossier réseau'); });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await (await g.fetch(RISKS)).text()).toBe('direct');
    expect(await (await g.fetch('https://tile.openstreetmap.org/1/1/1.png')).text()).toBe('direct');
    expect(relayed).toEqual([RISKS, 'https://tile.openstreetmap.org/1/1/1.png']);
    expect(g.own().get('georisques')).toMatchObject({ calls: 1 });
    expect(await g.calls()).toBeNull();
  });
  it('drops what a parcel left behind still asks for, except what every parcel shares', async () => {
    const stopped: string[] = [];
    give = (u, _s, signal) => new Promise((done, no) => { signal.addEventListener('abort', () => { stopped.push(u.hostname); no(signal.reason); }); if (u.hostname.startsWith('meteo')) setTimeout(() => done({ type: 'text/plain', body: Buffer.from('ok') }), 60); });
    const g = await start(() => make());
    const parcel = g.fetch(RISKS);
    const shared = g.fetch('https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/REF_STATION/a.data');
    await new Promise((r) => setTimeout(r, 25));
    g.leave();
    await expect(parcel).rejects.toMatchObject({ name: 'AbortError' });
    expect(await (await shared).text()).toBe('ok');
    give = () => json({ data: [2] });
    expect(await (await g.fetch(RISKS)).json()).toEqual({ data: [2] });
  });
  it('the last page to leave stops the call', async () => {
    let stopped = false;
    give = (_u, _s, signal) => new Promise((_, no) => signal.addEventListener('abort', () => { stopped = true; no(signal.reason); }));
    const g = await start(() => make());
    const p = g.fetch(RISKS);
    await new Promise((r) => setTimeout(r, 25));
    g.leave();
    await expect(p).rejects.toThrow();
    await vi.waitFor(() => expect(stopped).toBe(true));
  });
  it('a server that stops half-way gives an error, never an empty answer', async () => {
    let go = () => {};
    give = async () => { await new Promise<void>((r) => { go = r; }); return json({ data: [1] }); };
    const g = await start(() => make());
    const p = g.fetch(RISKS);
    const said = expect(p).rejects.toBeInstanceOf(TypeError);
    await vi.waitFor(() => expect(asked.length).toBe(1));
    server.closeAllConnections();
    await said;
    go();
  });
  it('an older answer is told, with its date', async () => {
    const { oldAnswers } = await import('../../src/data/gateway');
    const b = make();
    await b.ask({ url: RISKS });
    const day = t;
    t += 40 * DAY;
    give = () => { throw new Error('fermé'); };
    const g = await start(() => b);
    const r = await g.fetch(RISKS);
    expect([r.status, r.headers.get('X-Polis-Source'), r.headers.get('X-Polis-Date')]).toEqual([200, 'old', new Date(day).toISOString()]);
    expect(oldAnswers()).toEqual([{ name: 'Géorisques', at: day }]);
  });
  it('refuses a question that is not one', async () => {
    await start(() => make());
    const post = async (body: string) => (await fetch(`${base}api/sources/ask`, { method: 'POST', body })).status;
    expect([await post('x'), await post('{"asks":[]}'), await post('{"asks":[{"url":3}]}'), await post(JSON.stringify({ asks: Array(81).fill({ url: RISKS }) }))]).toEqual([400, 400, 400, 400]);
    expect((await fetch(`${base}api/sources/ask?url=${encodeURIComponent(RISKS)}`)).status).toBe(404);
  });
});

describe('shared with the lab', () => {
  const ADDRESS = '192.168.7.7';
  it('nothing without the class code; then a second PC gets what the first one asked for, with no new call', async () => {
    const lab = createLab({ address: ADDRESS, code: 'ABCD-2345' });
    const api = createApi({}, new KeyStore(null), lab, { sources: sourcesRoute(() => make()) });
    const server = http.createServer((req, res) => lab.gate(req, res, () => api(req, res, () => res.end())));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    const host = `${ADDRESS}:${port}`;
    const say = (url: string, headers: http.OutgoingHttpHeaders, body: string) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((done, no) => {
      http.request({ host: '127.0.0.1', port, path: url, method: 'POST', headers: { host, origin: `http://${host}`, ...headers } }, (r) => { let text = ''; r.on('data', (c) => (text += c)).on('end', () => done({ status: r.statusCode!, headers: r.headers, text })); }).on('error', no).end(body);
    });
    try {
      const enter = async () => (await say('/login', {}, 'code=ABCD-2345')).headers['set-cookie']![0].split(';')[0];
      const ask = (url: string, headers: http.OutgoingHttpHeaders) => say('/api/sources/ask', headers, JSON.stringify({ asks: [{ url }] }));
      const out = await ask(RISKS, {});
      expect([out.status === 200, asked.length]).toEqual([false, 0]);
      const [one, two] = [await enter(), await enter()];
      expect(one).not.toBe(two);
      expect((await ask(RISKS, { cookie: one })).text).toContain('"state":"new"');
      expect((await ask(RISKS, { cookie: two })).text).toContain('"state":"kept"');
      expect(asked.length).toBe(1);
      // Another site open in the same browser cannot use it, and nobody makes it a relay.
      expect((await ask(RISKS, { cookie: two, origin: 'http://ailleurs.example' })).status).toBe(403);
      for (const url of ['http://127.0.0.1:11434/api/tags', 'https://example.com/', 'http://georisques.gouv.fr/api/v1/gaspar/risques']) expect((await ask(url, { cookie: two })).text).toContain('"status":403');
      expect(asked.length).toBe(1);
    } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
  });
});
