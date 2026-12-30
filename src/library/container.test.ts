import { createHash } from 'node:crypto';
import { blankBrief } from '../brief/brief';
import { readAsset, type Asset } from './asset';
import { openPolis, packProject, readProject, sha256Of, writeProject, type PlacedModel, type Project } from './container';

const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const v1 = () => ({
  format: 'polis' as const, version: 1 as const, savedAt: '2026-12-27T10:00:00.000Z', parcel: { id: '75111 BL 0012', at: [2.379, 48.859] as [number, number] },
  drawing: null, brief: { ...blankBrief('75111 BL 0012'), goal: 'Un atelier' }, streetWidthM: 12,
});
const model = new TextEncoder().encode('un modèle '.repeat(5000));
const scan = new Uint8Array(300_000).map((_, i) => i * 7);
const asset = (b: Uint8Array, name: string, kind: Asset['kind']): Asset => ({ sha256: hash(b), size: b.length, name, kind, source: 'Atelier', licence: 'CC BY 4.0', author: 'Ana', date: '2026-12', frame: { crs: 'local', unit: 0.001, up: 'z' } });
const placed: PlacedModel = { sha256: hash(model), kind: '3dm', placement: { at: [1, 2], from: 'sol', up: 0, turn: 12, unit: 0.001, scale: 1, axis: 'z', card: false, bare: false, visible: true } };
const full = (): Project => ({ project: v1(), models: [placed], assets: [asset(model, 'halle.3dm', 'model'), asset(scan, 'cour.sog', 'scan')] });
const files = () => new Map([[hash(model), new Blob([model])], [hash(scan), new Blob([scan])]]);
const raw = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/** Replaces text by another of the same length, everywhere or at one place. */
async function swap(b: Blob, from: string, to: string, only?: number): Promise<Blob> {
  const d = Buffer.from(await raw(b));
  for (let at = d.indexOf(from), k = 0; at >= 0; at = d.indexOf(from, at + 1), k++) if (only === undefined || only === k) d.write(to, at);
  return new Blob([d]);
}

describe('project text', () => {
  it('without files is version 1, as before', () => {
    const text = writeProject({ project: v1(), models: [], assets: [] });
    expect(JSON.parse(text)).toEqual(v1());
    expect(readProject(text)).toEqual({ project: v1(), models: [], assets: [], lost: 0 });
  });
  it('with files says version 2 and comes back the same', () => {
    const text = writeProject(full());
    expect(JSON.parse(text).version).toBe(2);
    expect(readProject(text)).toEqual({ ...full(), lost: 0 });
  });
  it('says what it could not read, and opens the rest', () => {
    const v = JSON.parse(writeProject(full()));
    v.assets[0].sha256 = '../../x';
    v.models[0].placement.at = ['a'];
    expect(readProject(JSON.stringify(v))).toMatchObject({ lost: 2, models: [], assets: [{ name: 'cour.sog' }], project: { parcel: { id: '75111 BL 0012' } } });
  });
  it('checks a version 2 project as strictly as a version 1', () => {
    const v = JSON.parse(writeProject(full()));
    v.parcel.id = '<img>';
    expect(() => readProject(JSON.stringify(v))).toThrow('parcelle');
  });
  it('refuses a version it does not know', () => expect(() => readProject(JSON.stringify({ ...v1(), version: 4 }))).toThrow('plus récente'));
  it('never takes a confirmation from a file', () => {
    const rule = { key: 'hauteur_max_m', value: '18', unit: 'm', article: '10', page: '4', quote: 'La hauteur ne dépasse pas 18 m', documentId: 'd', zoneCode: 'UG', confirmed: true, atTable: true, ticks: ['x'] };
    const text = writeProject(readProject(JSON.stringify({ ...v1(), typedRules: [rule] })));
    expect(text).toContain('La hauteur');
    expect(text).not.toMatch(/confirmed|atTable|ticks/);
  });
  it('keeps only the last part of a name', () => expect(readAsset({ ...asset(model, 'x', 'model'), name: 'C:\\Users\\ana\\..\\halle\u202e.3dm' })?.name).toBe('halle .3dm'));
});

describe('project with its files', () => {
  it('gives every file back', async () => {
    const p = await openPolis(await packProject(full(), files()));
    expect(p.project).toEqual(v1());
    expect(p.models).toEqual([placed]);
    expect([...p.carried]).toEqual([hash(model), hash(scan)]);
    expect(await raw(await p.file(hash(scan)))).toEqual(scan);
    expect(await raw(await p.file(hash(model)))).toEqual(model);
  });
  it('says which files did not come', async () => {
    const p = await openPolis(await packProject(full(), new Map([...files()].slice(0, 1))));
    expect([...p.carried]).toEqual([hash(model)]);
    expect(p.assets).toHaveLength(2);
    await expect(p.file(hash(scan))).rejects.toThrow('pas dans le projet');
  });
  it('opens the files of today', async () => {
    const p = await openPolis(new Blob([JSON.stringify(v1(), null, 2)]));
    expect([p.project, p.carried.size]).toEqual([v1(), 0]);
  });
  it('does not pack a file that changed', () => expect(packProject(full(), new Map([[hash(model), new Blob([scan])]]))).rejects.toThrow('a changé'));
  it('finds a changed byte', async () => {
    const p = await openPolis(await swap(await packProject(full(), files()), 'un mod', 'UN MOD', 7));
    await expect(p.file(hash(model))).rejects.toThrow('halle.3dm');
  });
  it.each(['../../../', '/etc/pass', 'C:\\Window'])('refuses a path for a name: %s', async (bad) => {
    const name = `assets/${hash(model)}`;
    await expect(openPolis(await swap(await packProject(full(), files()), name, bad.padEnd(name.length, 'a')))).rejects.toThrow('inattendu');
  });
  it('refuses the same name twice, and two files over the same bytes', async () => {
    const zip = await packProject(full(), files());
    await expect(openPolis(await swap(zip, `assets/${hash(scan)}`, `assets/${hash(model)}`))).rejects.toThrow('inattendu');
    const d = Buffer.from(await raw(zip));
    const second = d.lastIndexOf('PK\x01\x02');
    d.writeUInt32LE(d.readUInt32LE(d.indexOf('PK\x01\x02') + 42), second + 42);
    await expect(openPolis(new Blob([d]))).rejects.toThrow('abîmé');
  });
  it('refuses anything compressed: nothing can swell', async () => {
    const d = Buffer.from(await raw(await packProject(full(), files())));
    d.writeUInt16LE(8, d.indexOf('PK\x01\x02') + 10);
    await expect(openPolis(new Blob([d]))).rejects.toThrow('recompressé');
  });
  it('refuses a size larger than the file', async () => {
    const d = Buffer.from(await raw(await packProject(full(), files())));
    const e = d.lastIndexOf('PK\x01\x02');
    d.writeUInt32LE(3e9, e + 20);
    d.writeUInt32LE(3e9, e + 24);
    await expect(openPolis(new Blob([d]))).rejects.toThrow('archive');
  });
  it('refuses a file cut short, wherever it is cut', async () => {
    const zip = await packProject(full(), files());
    for (const part of [0.0001, 0.3, 0.9, 0.9999]) await expect(openPolis(zip.slice(0, Math.ceil(zip.size * part)))).rejects.toThrow(/Polis|incomplet/);
  });
  it('refuses a project whose figures changed, even when they still read', async () => {
    const zip = await packProject(full(), files());
    await expect(openPolis(await swap(zip, '"streetWidthM":12', '"streetWidthM":92'))).rejects.toThrow('abîmé');
  });
  it('gives the same SHA-256 with and without the browser’s own calculation', async () => {
    const own = await sha256Of(new Blob([scan]));
    vi.stubGlobal('crypto', {});
    const seen: number[] = [];
    expect(await sha256Of(new Blob([scan]), (p) => seen.push(p))).toBe(own);
    vi.unstubAllGlobals();
    expect([own, seen.at(-1)]).toEqual([hash(scan), 1]);
  });
});
