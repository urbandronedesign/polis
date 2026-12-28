import { blankBrief } from '../brief/brief';
import { pointInside, readProjectFile } from './file';

const good = () => ({
  format: 'polis', version: 1, savedAt: '2026-12-27T10:00:00.000Z', parcel: { id: '75111 BL 0012', at: [2.379, 48.859] },
  drawing: { corners: '0.00,0.00 1.00,0.00', project: { blocks: [{ id: 1, outline: [[0, 0], [10, 0], [10, 8]], holes: [[[2, 1], [3, 2], [3, 1]]], from: 0, levels: 4, floorH: 3 }], baseZ: 38.55, testRule: false, testSides: [1] } },
  brief: { ...blankBrief('75111 BL 0012'), goal: 'Un atelier' }, streetWidthM: 12,
});
const read = (change: (f: any) => void) => () => { const f = good(); change(f); return readProjectFile(JSON.stringify(f)); };

describe('project file', () => {
  it('gives back exactly what was saved', () => expect(read(() => {})()).toEqual(good()));
  it('remembers the buildings taken away', () => {
    const id = 'BATIMENT0000000240000001';
    expect(read((f) => { f.drawing.project.hidden = [id]; })().drawing!.project.hidden).toEqual([id]);
  });
  it('carries the cut of the Google view, and opens without it when it is damaged', () => {
    const cut = { corners: '0,0', cut: { on: true, start: 'drawn', margin: 0.5, outlines: [{ ring: [[0, 0], [5, 0], [5, 5]], keep: false }] } };
    expect(read((f) => { f.cut = cut; })().cut).toEqual(cut);
    const damaged = read((f) => { f.cut = { corners: '0,0', cut: { ...cut.cut, outlines: [{ ring: [[0, 'x']] }] } }; })();
    expect(damaged).toEqual(good());
    expect('cut' in damaged).toBe(false);
  });
  it('keeps the newer fields of a brief, and opens a brief written without them', () => {
    const more = { seen: 'Un banc au soleil', users: 'Les voisins, le soir', rooms: [{ name: 'Atelier', areaM2: 40, note: '' }, { name: 'Cour', areaM2: null, note: 'ouverte' }] };
    expect(read((f) => { Object.assign(f.brief, more); })().brief).toEqual({ ...good().brief, ...more });
    const old = read(() => {})().brief!;
    expect('seen' in old || 'users' in old || 'rooms' in old).toBe(false);
    expect(read((f) => { f.brief.seen = 'x'.repeat(30_000); })().brief!.seen).toHaveLength(20_000);
  });
  it('keeps nothing it does not know', () => {
    const f = read((x) => { x.apiKey = 'k'; x.brief.extra = 1; x.drawing.project.rules = []; x.drawing.project.blocks[0].script = 'x'; })();
    expect(f).toEqual(good());
  });
  it.each<[string, (f: any) => void]>([
    ['other format', (f) => { f.format = 'autre'; }],
    ['newer version', (f) => { f.version = 2; }],
    ['bad parcel', (f) => { f.parcel.id = '<img>'; }],
    ['bad place', (f) => { f.parcel.at = [2, 'x']; }],
    ['outline of two points', (f) => { f.drawing.project.blocks[0].outline.pop(); }],
    ['coordinate that is no number', (f) => { f.drawing.project.blocks[0].outline[0][0] = null; }],
    ['too many floors', (f) => { f.drawing.project.blocks[0].levels = 1e6; }],
    ['two volumes with one id', (f) => { f.drawing.project.blocks.push(f.drawing.project.blocks[0]); }],
    ['text for a budget', (f) => { f.brief.budgetEur = '1'; }],
    ['rooms that are no list', (f) => { f.brief.rooms = 'salon'; }],
    ['too many rooms', (f) => { f.brief.rooms = Array(201).fill({ name: '', areaM2: 1, note: '' }); }],
    ['a room with a text for its area', (f) => { f.brief.rooms = [{ name: 'a', areaM2: '12', note: '' }]; }],
  ])('refuses: %s', (_name, change) => expect(read(change)).toThrow(/Polis/));
  it('refuses what is not JSON', () => expect(() => readProjectFile('bonjour')).toThrow('pas un projet Polis'));
});

describe('pointInside', () => {
  it('stays in an L-shaped parcel and out of a hole', () => {
    const [x, y] = pointInside({ type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10], [0, 0]]] });
    expect(x > 0 && y > 0 && (x < 1 || y < 1)).toBe(true);
    const [u, v] = pointInside({ type: 'MultiPolygon', coordinates: [[[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[1, 1], [9, 1], [9, 9], [1, 9], [1, 1]]]] });
    expect(u > 1 && u < 9 && v > 1 && v < 9).toBe(false);
  });
});
