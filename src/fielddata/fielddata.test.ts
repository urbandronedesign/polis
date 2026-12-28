import { describe, expect, it } from 'vitest';
import { toLambert93 } from '../dxf/lambert';
import { readParts } from '../project/parts';
import { flatten } from './blur';
import { readShot, sentBy, timeInName } from './exif';
import { toGeoJson, withoutSensitive } from './export';
import { factsOf } from './facts';
import { bytes, exif, exifBlock, heic, jpeg, png, shotExif, u32, walkGpx, webp, xmpBlock } from './fixtures';
import { fromLambert93, metres, vague, type LonLat } from './geo';
import { readField, readItem, sayWhere, sensitive, type FieldData, type Item } from './model';
import { openFile } from './open';
import { fieldPart } from './part';
import { dateOf, fromFile, guessShift, placeAll } from './place';
import { layPicture } from './points';
import { ALL, density, details, passes, rowsOf, sayMany } from './show';
import { readCsv, readTable } from './table';
import { ahead, toWall, toWorld } from './time';
import { lighter, onTrack, readGeoJson, readGpx, readKml } from './track';
import { readVoice } from './voice';
import { placesIn, readSubtitles } from './words';

const PARIS: LonLat = [2.3801, 48.8551];
const NANTES: LonLat = [-1.5584, 47.2201];
const near = (a: LonLat | null, b: LonLat, m = 0.1) => { expect(a).not.toBeNull(); expect(metres(a!, b)).toBeLessThan(m); };
const item = (p: Partial<Item> = {}): Item => ({ id: 'a1', kind: 'note', title: '', text: '', where: { at: PARIS, how: 'main', error: 5 }, tags: {}, ...p });

describe('place written in the photo', () => {
  const places: [string, LonLat][] = [['Paris', PARIS], ['Nantes, west', NANTES], ['Sydney, south', [151.2093, -33.8688]], ['Rio, south and west', [-43.1729, -22.9068]]];
  const files: [string, (e: Uint8Array) => Uint8Array, string][] = [
    ['JPEG', (e) => jpeg(exifBlock(e)), 'image/jpeg'], ['PNG', png, 'image/png'], ['WebP', webp, 'image/webp'], ['HEIC', (e) => heic(e), 'image/heic'],
    ['HEIC, no Exif head', (e) => heic(e, { exifHead: false }), 'image/heic'], ['HEIC, in idat', (e) => heic(e, { inIdat: true }), 'image/heic'], ['HEIC, iloc 0', (e) => heic(e, { version: 0 }), 'image/heic'],
  ];
  for (const [f, make, media] of files) for (const [name, at] of places) for (const little of [true, false]) it(`${f} ${name} ${little ? 'II' : 'MM'}`, () => {
    const s = readShot(make(shotExif({ at, dir: 271.5, error: 4.8, lead: '+01:00', little })), media);
    near(s.at, at);
    expect(s).toMatchObject({ dir: 271.5, error: 4.8, time: '2026-03-14T10:42:05', lead: 60, has: true });
    expect(s.open).toBeCloseTo(69.4, 0);
  });
  it('reads XMP as attributes and as elements', () => {
    const a = readShot(jpeg(xmpBlock('<x exif:GPSLatitude="47,13.206N" exif:GPSLongitude="1,33.504W" exif:GPSImgDirection="905/10" exif:DateTimeOriginal="2026-03-14T10:42:05+01:00"/>')), 'image/jpeg');
    near(a.at, NANTES, 1);
    expect(a).toMatchObject({ dir: 90.5, time: '2026-03-14T10:42:05', lead: 60 });
    near(readShot(jpeg(xmpBlock('<exif:GPSLatitude>33,52.128S</exif:GPSLatitude><exif:GPSLongitude>151,12.558E</exif:GPSLongitude>')), 'image/jpeg').at, [151.2093, -33.8688], 1);
  });
  it('invents nothing: null island, no signal, impossible angles, empty seconds', () => {
    expect(readShot(jpeg(exifBlock(shotExif({ at: [0, 0] }))), 'image/jpeg').at).toBeNull();
    const none = readShot(jpeg(exifBlock(exif({ own: [[0x9003, 2, '0000:00:00 00:00:00']], gps: [[9, 2, 'V'], [1, 2, 'N']] }))), 'image/jpeg');
    expect(none).toMatchObject({ at: null, time: null, void: true, has: true });
    expect(readShot(jpeg(exifBlock(exif({ gps: [[1, 2, 'N'], [2, 5, [[95, 1], [0, 1], [0, 1]]], [3, 2, 'E'], [4, 5, [[2, 1], [0, 1], [0, 1]]]] }))), 'image/jpeg').at).toBeNull();
    near(readShot(jpeg(exifBlock(exif({ gps: [[1, 2, 'N'], [2, 5, [[48, 1], [51306, 1000], [0, 0]]], [3, 2, 'E'], [4, 5, [[2, 1], [22806, 1000], [0, 0]]]] }))), 'image/jpeg').at, PARIS, 1);
  });
  it('never breaks on a damaged file: every cut and 4000 random changes', () => {
    const e = shotExif({ at: PARIS, dir: 10 });
    for (const [b, media] of [[jpeg(exifBlock(e)), 'image/jpeg'], [heic(e), 'image/heic'], [heic(e, { inIdat: true }), 'image/heic'], [png(e), 'image/png'], [webp(e), 'image/webp']] as const) {
      for (let n = 0; n < b.length; n++) expect(() => readShot(b.subarray(0, n), media)).not.toThrow();
      let seed = 1;
      for (let k = 0; k < 800; k++) { const c = b.slice(); for (let i = 0; i < 4; i++) { seed = (seed * 16807) % 2147483647; c[seed % c.length] = seed >> 8; } expect(() => readShot(c, media)).not.toThrow(); }
    }
  });
  it('knows names given by phones from names given by messaging apps', () => {
    expect(timeInName('IMG_20260314_104205.jpg')).toEqual({ time: '2026-03-14T10:42:05', world: false });
    expect(timeInName('PXL_20260314_094205123.jpg')).toEqual({ time: '2026-03-14T09:42:05', world: true });
    expect(timeInName('IMG-20260314-WA0007.jpg')).toBeNull();
    expect(sentBy('WhatsApp Image 2026-03-14 at 10.42.05.jpeg')).toBe('WhatsApp');
    expect(sentBy('photo_2026-03-14_10-42-05.jpg')).toBe('Telegram');
    expect(timeInName('DSC_0042.jpg')).toBeNull();
  });
});

describe('hours', () => {
  it('knows summer and winter time in France', () => {
    expect(ahead(Date.UTC(2026, 0, 10))).toBe(60);
    expect(ahead(Date.UTC(2026, 6, 10))).toBe(120);
    expect(new Date(toWorld('2026-07-10T10:00:00')).toISOString()).toBe('2026-07-10T08:00:00.000Z');
    expect(toWall(Date.UTC(2026, 2, 29, 0, 59))).toBe('2026-03-29T01:59:00');
    expect(toWall(Date.UTC(2026, 2, 29, 1, 0))).toBe('2026-03-29T03:00:00');
  });
  it('says when the GPS fix is older than the photo, not when the clock is in another zone', () => {
    const clue = (fix: [string, number, number, number]) => ({ shot: readShot(jpeg(exifBlock(shotExif({ at: PARIS, lead: '+01:00', error: 5, fix }))), 'image/jpeg'), named: null });
    expect(fromFile(clue(['2026:03:14', 9, 42, 0])).old).toBe(0);
    const old = fromFile(clue(['2026:03:14', 9, 30, 5]));
    expect(old.old).toBe(12);
    expect(old.where!.error).toBeGreaterThan(500);
    expect(fromFile(clue(['2026:03:14', 7, 42, 0])).old).toBe(0);
  });
});

describe('place by the hour', () => {
  const gpx = readGpx(walkGpx(NANTES, '2026-03-14T09:00:00Z'));
  const photo = (id: string, time: string): Item => item({ id, kind: 'photo', where: null, time });
  it('reads the track and finds the person on it', () => {
    expect(gpx.routes[0].name).toBe('Marche & essai');
    const p = onTrack(gpx.routes, Date.parse('2026-03-14T09:05:05Z'))!;
    expect(Math.abs(metres(p.at, NANTES) - 12 * 30.5)).toBeLessThan(1);
    expect(p.error).toBeLessThan(20);
    expect(onTrack(gpx.routes, Date.parse('2026-03-14T12:00:00Z'))).toBeNull();
  });
  it('a camera 7 min 40 s late: found from three placed photos, and the others then stand within 25 m', () => {
    const truth = [100, 300, 500, 700, 900, 1100].map((s) => ({ s, at: onTrack(gpx.routes, Date.parse('2026-03-14T09:00:00Z') + s * 1000)!.at }));
    const world = (s: number) => Date.parse('2026-03-14T09:00:00Z') + (s - 460) * 1000;
    const g = guessShift(truth.slice(0, 4).map((t) => ({ at: t.at, world: world(t.s) })), gpx.routes)!;
    expect(Math.abs(g.shift - 460)).toBeLessThanOrEqual(4);
    const out = placeAll([photo('x', toWall(world(900))), photo('y', toWall(world(1100)))], gpx.routes, g.shift, new Map());
    near(out[0].where!.at, truth[4].at, 25);
    near(out[1].where!.at, truth[5].at, 25);
    expect(out[0].where!.how).toBe('trace');
  });
  it('does not guess a clock from photos taken in one spot', () => expect(guessShift([1, 2, 3, 4].map((k) => ({ at: NANTES, world: k })), gpx.routes)).toBeNull());
  it('says nothing inside a long hole of the track', () => {
    const [a, b] = [gpx.routes[0].points[0], { at: PARIS, t: Date.parse('2026-03-14T11:00:00Z') }];
    expect(onTrack([{ name: '', points: [a, b] }], Date.parse('2026-03-14T10:00:00Z'))).toBeNull();
  });
  it('between two photos of the same walk, estimated and said so; never far in time; never over a hand', () => {
    const b: LonLat = [PARIS[0] + 0.002, PARIS[1]];
    const placed = [item({ id: 'p1', kind: 'photo', time: '2026-03-14T10:00:00', where: { at: PARIS, how: 'gps', error: 5 } }), item({ id: 'p2', kind: 'photo', time: '2026-03-14T10:04:00', where: { at: b, how: 'gps', error: 5 } })];
    const out = placeAll([...placed, photo('m', '2026-03-14T10:02:00'), photo('far', '2026-03-14T11:30:00'), { ...photo('h', '2026-03-14T10:02:00'), where: { at: NANTES, how: 'main', error: 1 } }], [], 0, new Map());
    near(out[2].where!.at, [PARIS[0] + 0.001, PARIS[1]], 1);
    expect(out[2].where!.how).toBe('voisines');
    expect(out[2].where!.error).toBeGreaterThan(30);
    expect(sayWhere(out[2])).toContain('Estimé');
    expect(out[3].where).toBeNull();
    expect(out[4].where!.at).toEqual(NANTES);
  });
  it('keeps a line light without moving it', () => {
    const line = gpx.routes[0].points.map((p) => p.at);
    expect(lighter(line).length).toBeLessThan(6);
  });
});

describe('tables and layers', () => {
  it('Lambert-93 there and back, under a millimetre', () => { for (const p of [PARIS, NANTES, [7.75, 48.58], [-4.48, 48.39], [9.1, 41.6]] as LonLat[]) expect(metres(fromLambert93(toLambert93(p)), p)).toBeLessThan(0.001); });
  it('reads degrees with commas, swapped columns, Lambert-93 and one column for both', () => {
    near(readTable('nom;latitude;longitude\nA;48,8551;2,3801').rows[0].at, PARIS);
    near(readTable('nom,x,y\nA,47.2201,-1.5584').rows[0].at, NANTES);
    const [x, y] = toLambert93(NANTES);
    const l = readTable(`nom\tX\tY\nA\t${x.toFixed(2)}\t${y.toFixed(2)}`);
    near(l.rows[0].at, NANTES);
    expect(l.crs).toContain('Lambert-93');
    near(readTable('nom;gps\nA;48.8551, 2.3801').rows[0].at, PARIS);
    near(readTable('nom;coordonnées\nA;48,8551 2,3801').rows[0].at, PARIS);
  });
  it('keeps quotes, line breaks, dates, and lines without a place', () => {
    const t = readTable('nom;adresse;date;note;bancs\r\n"Le ""petit"" bar";12 rue X;14/03/2026 9h30;"deux\nlignes";3\r\nB;;;;');
    expect(t.rows[0]).toMatchObject({ name: 'Le "petit" bar', address: '12 rue X', time: '2026-03-14T09:30:00', text: 'deux\nlignes', more: { bancs: '3' }, at: null });
    expect(t.lost).toBe(2);
    expect(readCsv('a,b\n1,"x;y;z"')).toEqual([['a', 'b'], ['1', 'x;y;z']]);
  });
  it('says what is wrong with a table', () => {
    expect(() => readTable('nom;note\nA;b')).toThrow(/Aucune colonne de lieu/);
    expect(() => readTable('nom;x;y\nA;12;99999')).toThrow(/ni des degrés/);
    expect(() => readTable(`lat;lon\n${'1;2\n'.repeat(1200)}`)).toThrow(/plus de 1000/);
  });
  it('KML and GeoJSON, with script taken as text', () => {
    const k = readKml('<kml><Placemark><name>Banc</name><description><![CDATA[<b>vieux</b><script>alert(1)</script>]]></description><Point><coordinates>2.3801,48.8551,0</coordinates></Point></Placemark><Placemark><name>L</name><LineString><coordinates>2,48 2.1,48.1</coordinates></LineString></Placemark></kml>');
    expect(k.spots[0]).toMatchObject({ at: PARIS, name: 'Banc' });
    expect(k.spots[0].text).not.toContain('<');
    expect(k.routes).toHaveLength(1);
    expect(readGeoJson({ type: 'Feature', properties: { nom: 'X', n: 3 }, geometry: { type: 'Point', coordinates: PARIS } }, (p) => p).spots[0]).toMatchObject({ name: 'X', at: PARIS });
  });
  it('refuses entity bombs, and long hostile text does not hang', () => {
    expect(() => readGpx('<!DOCTYPE x [<!ENTITY a "aaaa">]><gpx>&a;</gpx>')).toThrow(/bloquer/);
    const t = performance.now();
    readKml('<Placemark>'.repeat(100_000));
    readGpx(`<gpx><wpt lat="1" lon="1">${'<name'.repeat(100_000)}`);
    placesIn('rue '.repeat(50_000));
    readSubtitles('-->'.repeat(100_000));
    expect(performance.now() - t).toBeLessThan(4000);
  });
});

describe('interviews', () => {
  it('reads subtitles with their hours', () => expect(readSubtitles('WEBVTT\n\n00:01:05.000 --> 00:01:09.000\n<v A>Je passe <i>ici</i>\n\n2\n01:00:00,5 --> 01:00:02,0\nOui')).toEqual([{ t: 65, text: 'Je passe ici' }, { t: 3600, text: 'Oui' }]));
  it('finds the places named, and no others', () => {
    const got = placesIn('Avant j’habitais 12 bis rue de la Roquette, puis près du square Maurice Gardette. Le parc est grand. Je vais à la place Viarme et au marché.').map((p) => p.words);
    expect(got).toEqual(['12 bis rue de la Roquette', 'square Maurice Gardette', 'place Viarme']);
  });
  it('blanks the place inside a voice file and keeps its hour', () => {
    const secs = Date.UTC(2026, 2, 14, 9, 42, 5) / 1000 + 2_082_844_800;
    const f = bytes(u32(20), 'ftypM4A ', u32(0), 'M4A ', u32(32), 'mvhd', [0, 0, 0, 0], u32(secs), u32(secs), new Array<number>(20).fill(0), '©xyz +48.8551+002.3801+040/'.replace('©', '\u00a9'));
    const v = readVoice(f);
    near(v.at, PARIS);
    expect(v.time).toBe('2026-03-14T10:42:05');
    expect(String.fromCharCode(...v.clean)).not.toContain('48.85');
    expect(v.clean.length).toBe(f.length);
    expect(() => readVoice(bytes('MZ programme'))).toThrow(/pas un enregistrement/);
  });
});

describe('files of every kind', () => {
  const text = (s: string) => new TextEncoder().encode(s);
  it('opens each by its content and refuses the rest in clear words', async () => {
    expect((await openFile('m.gpx', text(walkGpx(PARIS, '2026-03-14T09:00:00Z')))).is).toBe('geo');
    expect((await openFile('t.csv', text('lat;lon\n48.85;2.38'))).is).toBe('table');
    const [x, y] = toLambert93(PARIS);
    const g = await openFile('l93.geojson', text(JSON.stringify({ type: 'Point', coordinates: [x, y] })));
    expect(g.is === 'geo' && g.said).toContain('Lambert-93');
    if (g.is === 'geo') near(g.geo.spots[0].at, PARIS);
    await expect(openFile('a.xlsx', bytes('PK'))).rejects.toThrow(/CSV UTF-8/);
    await expect(openFile('a.svg', text('<svg onload="x()"/>'))).rejects.toThrow(/code/);
    await expect(openFile('a.jpg', text('MZ rien'))).rejects.toThrow(/abîmé/);
    await expect(openFile('a.geojson', text('{'))).rejects.toThrow(/abîmé/);
    // 60 000 × 60 000 pixels announced in a few bytes.
    await expect(openFile('b.png', bytes([0x89], 'PNG\r\n', [0x1a, 0x0a], u32(13), 'IHDR', u32(60000), u32(60000), [8, 6, 0, 0, 0]))).rejects.toThrow(/trop grande/);
  });
});

describe('what is kept', () => {
  const data: FieldData = {
    layers: [{ id: 'l1', name: 'Usages', question: 'Que font-ils ?', form: 'classes', classes: [{ id: 'c1', name: 'Assis', color: '#0b6ea8', symbol: 'rond' }, { id: 'c2', name: 'Passe', color: '#c25a00', symbol: 'carre' }] }, { id: 'l2', name: 'Confort', question: '', form: 'echelle', classes: [], scale: { min: 1, max: 5, low: 'non', high: 'oui' } }],
    items: [
      item({ id: 'n1', tags: { l1: 'c1', l2: 4 }, time: '2026-03-14T10:00:00', timeBy: 'main', author: 'Lou' }),
      item({ id: 'e1', kind: 'entretien', text: 'On s’assoit là.', consent: { given: false, what: '' } }),
      item({ id: 'e2', kind: 'entretien', consent: { given: true, what: 'texte' } }),
      item({ id: 'f1', kind: 'photo', file: { sha256: 'a'.repeat(64), size: 10, name: 'photo.jpg', kind: 'image', source: '', licence: '', author: '', date: '', frame: null } }),
      item({ id: 'k1', kind: 'comptage', time: '2026-03-15T09:00:00', timeBy: 'appareil', count: { minutes: 10, by: [{ name: 'À pied', n: 42 }, { name: 'À vélo', n: 0 }] } }),
      item({ id: 'b1', before: true }),
    ],
  };
  it('reads its own output to the same, through the project file', () => {
    const once = readField(data)!;
    expect(readField(JSON.parse(JSON.stringify(once)))).toEqual(once);
    expect(once.items).toHaveLength(6);
    const p = readParts([{ name: 'observations', version: 1, data }], [fieldPart as never]);
    expect(p.parts).toHaveLength(1);
    expect(fieldPart.files!(once)).toHaveLength(1);
  });
  it('drops what it does not know, and a true place beside a vague one', () => {
    const i = readItem({ ...item({ vague: 50, first: { at: PARIS, how: 'gps', error: 3 } }), evil: 1, tags: { l1: 'zz', __proto__: 1 }, time: 'hier' }, data.layers)!;
    expect(i.first).toBeUndefined();
    expect(i).not.toHaveProperty('evil');
    expect(i.tags).toEqual({});
    expect(i.time).toBeUndefined();
    expect(readItem({ ...item(), kind: 'constructor' }, [])).toBeNull();
    expect(readField({ items: 3 })).toBeNull();
  });
  it('holds back interviews without consent and photos nobody has checked', () => {
    expect(withoutSensitive(data).items.map((i) => i.id)).toEqual(['n1', 'e2', 'k1', 'b1']);
    const out = toGeoJson(withoutSensitive(data), '75111000AB0123');
    expect(out).not.toContain('Lou');
    expect(out).toContain('pas pour la journée');
    expect(JSON.parse(out).features[0].properties).toMatchObject({ Usages: 'Assis', Confort: 4, type: 'observation' });
    expect(factsOf(data).map((f) => f.id)).toEqual(['n1', 'e2', 'k1', 'b1']);
    expect(factsOf(data)[3].prediction).toBe(true);
    expect(sensitive({ ...data.items[3], faces: 'aucun' })).toEqual([]);
  });
  it('says number and dates, predictions apart', () => expect(sayMany(data.items)).toBe('5 observations, du 14/03/2026 au 15/03/2026 (3 sans date) · 1 prévision d’avant la visite'));
  it('a count of ten minutes is never a day', () => { expect(details(data.items[4]).join(' ')).toContain('Vaut pour ce moment seulement'); });
  it('filters by hour, and a count lasts', () => {
    const f = (h: [number, number]) => data.items.filter((i) => passes(i, { ...ALL, hours: h })).map((i) => i.id);
    expect(f([9, 10])).toEqual(['k1']);
    expect(f([10, 12])).toEqual(['n1']);
    expect(rowsOf(data.items, data.layers[0]).map((r) => r.n)).toEqual([1, 0, 5]);
  });
  it('a vague home: same answer nearby, within 50 m, and the grid does not give it away', () => {
    for (let k = 0; k < 200; k++) { const p: LonLat = [PARIS[0] + k * 1.7e-4, PARIS[1] + k * 0.9e-4]; for (const by of [50, 100]) expect(metres(vague(p, by), p)).toBeLessThanOrEqual(by * 1.01); expect(vague(vague(p, 50), 50)).toEqual(vague(p, 50)); }
  });
  it('density needs enough notes, and leaves out predictions and vague places', () => {
    const many = Array.from({ length: 40 }, (_, k) => item({ id: `d${k}`, where: { at: [PARIS[0] + (k % 7) * 5e-5, PARIS[1]], how: 'gps', error: 8 } }));
    expect(density(many.slice(0, 29))).toBeNull();
    expect(density(many.map((i) => ({ ...i, before: true as const })))).toBeNull();
    expect(Math.max(...density(many)!.map((c) => c.n))).toBeLessThanOrEqual(40);
  });
});

describe('drawings and blur', () => {
  it('lays a plan by points and tells its error', () => {
    const f = (x: number, y: number): LonLat => [PARIS[0] + x / (111320 * Math.cos((PARIS[1] * Math.PI) / 180)), PARIS[1] - y / 111226];
    const pic: [number, number][] = [[100, 100], [900, 120], [880, 700], [150, 650]];
    const two = layPicture(pic.slice(0, 2).map((p) => ({ pic: p, at: f(p[0] / 5, p[1] / 5) })), 1000, 800)!;
    expect(two.error).toBeNull();
    const four = layPicture(pic.map((p) => ({ pic: p, at: f(p[0] / 5, p[1] / 5) })), 1000, 800)!;
    expect(four.error!).toBeLessThan(0.3);
    near(four.corners[2], f(200, 160), 0.5);
    const off = layPicture(pic.map((p, i) => ({ pic: p, at: f(p[0] / 5 + (i === 2 ? 25 : 0), p[1] / 5) })), 1000, 800)!;
    expect(off.error!).toBeGreaterThan(8);
    expect(layPicture([{ pic: [1, 1], at: PARIS }, { pic: [2, 2], at: PARIS }], 1000, 800)).toBeNull();
  });
  it('the brush leaves nothing of a fine pattern', () => {
    const [w, h] = [200, 120];
    const px = new Uint8ClampedArray(w * h * 4).map((_, i) => ((i >> 2) % 2 ? 250 : 5));
    flatten(px, w, h, 100, 60, 40);
    const at = (x: number, y: number) => px[(y * w + x) * 4];
    expect(new Set(Array.from({ length: 20 }, (_, k) => at(95 + (k % 5), 55 + (k >> 2)))).size).toBe(1);
    expect(at(1, 1)).toBe(250);
  });
  it('dates come from the device, then from the name', () => expect(dateOf({ shot: readShot(jpeg(exifBlock(shotExif({}))), 'image/jpeg'), named: { time: '2020-01-01T00:00:00', world: false } })).toMatchObject({ time: '2026-03-14T10:42:05', by: 'appareil' }));
});
