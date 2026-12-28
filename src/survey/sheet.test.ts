import { decode, encode } from '../fielddata/sheet/code';
import { RESERVED, STRIP, mask, stripRects } from '../fielddata/sheet/marks';
import { OFFSET, toHouses, type Ground } from './ground';
import { makeFrame, type Pt } from '../volume/frame';
import { pagesHtml } from './print';
import { FAINT, fitScale, gridStep, viewOf } from './plan';
import { PAPER, pageCentre, planPage, questionsPage, SHEET_SCALES, suitedScale, TOPICS, WINDOW, type FieldSheet } from './sheet';

const box = (w: number, h: number, x = 0, y = 0): { ring: Pt[]; holes: Pt[][] } => ({ ring: [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], holes: [] });
const none = { ok: true, items: [] };
const data = { buildings: { ok: true, items: [{ polys: [box(400, 400)], height: 12 }] }, streets: { ok: true, items: ['Rue Sedaine', 'Boulevard Voltaire', 'Passage du Commandant Lamy', 'Rue de la Folie Méricourt', 'Rue Saint-Ambroise', 'Rue du Chemin Vert', 'Avenue Parmentier', 'Rue Popincourt', 'Place Léon Blum', 'Rue Camille Desmoulins'].map((name, i) => ({ name, line: [[-400, i * 9 - 40], [400, i * 9 - 40]] })) }, water: none, houses: { ok: true, items: [{ at: [0, 30], text: '93 bis' }, { at: [0.5, 30], text: '95' }] }, from: 'cadastre' } as unknown as Ground;
const sheet = (o: Partial<FieldSheet> = {}): FieldSheet => ({ parcelId: '75111000CV0042', place: '93 rue Sedaine, Paris 11e Arrondissement', parcel: [box(20, 40)], centre: [2.38, 48.856], scale: 500, topic: 'tout', sheet: 1, data, readOn: '27/12/2026', ...o });

/** Everything drawn with letters, with a generous width, and the filled boxes, outside the plan's clip. */
const letters = (svg: string) => [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"([^>]*)>([^<]*)</g)].map(([, x, y, s, more, t]) => {
  const w = t.length * +s * 0.5;
  const left = more.includes('"middle"') ? +x - w / 2 : more.includes('"end"') ? +x - w : +x;
  return { t, x: left, y: +y - +s * 0.75, w, h: +s };
});

describe('field sheet', () => {
  it('keeps its writing off the marks, inside the page, at every scale and topic', () => {
    for (const scale of SHEET_SCALES) for (const { id } of TOPICS) {
      const svg = planPage(sheet({ scale, topic: id, sheet: 12 })).split('<g id="polis-marks">')[0];
      const all = letters(svg);
      expect(all.length).toBeGreaterThan(15);
      for (const l of all) {
        expect(l.x >= 5 && l.x + l.w <= PAPER.w - 5 && l.y > 5 && l.y + l.h < PAPER.h - 5, `${id} ${scale} ${l.t}`).toBe(true);
        for (const r of RESERVED('A4P')) expect(l.x < r.x + r.w && l.x + l.w > r.x && l.y < r.y + r.h && l.y + l.h > r.y, `${id}: « ${l.t} » on a mark`).toBe(false);
      }
    }
    for (const r of RESERVED('A4P')) expect(r.x < WINDOW.x + WINDOW.w && r.x + r.w > WINDOW.x && r.y < WINDOW.y + WINDOW.h && r.y + r.h > WINDOW.y).toBe(false);
  });
  it('writes a code that gives the sheet back', () => {
    const s = sheet({ scale: 1000, topic: 'sons', sheet: 3 });
    const svg = planPage(s);
    const strip = stripRects('A4P')[0];
    const black = new Set([...svg.split('id="polis-marks"')[1].matchAll(/M([\d.]+) ([\d.]+)h1\.5/g)].map((m) => `${m[1]} ${m[2]}`));
    const bytes = Uint8Array.from({ length: STRIP.cols }, (_, c) => Array.from({ length: 8 }, (_, r) => Number(black.has(`${+(strip.x + c * 1.5).toFixed(3)} ${+(strip.y + r * 1.5).toFixed(3)}`)) ^ mask(c, r)).reduce((a, b) => a * 2 + b, 0));
    const spec = { format: 'A4P', parcelId: s.parcelId, sheet: 3, scale: 1000, centre: pageCentre(s.centre, 1000), map: WINDOW, topic: 2 } as const;
    expect([...bytes]).toEqual([...encode(spec)]);
    expect(decode(bytes)).toMatchObject({ parcelId: s.parcelId, sheet: 3, scale: 1000, topic: 2, map: WINDOW });
  });
  it('gives the centre of the page, not of the window', () => {
    // The window's middle is not the page's.
    const [x, y] = makeFrame(2.38, 48.856).toLocal(pageCentre([2.38, 48.856], 500));
    expect(x).toBeCloseTo(((105 - WINDOW.x - WINDOW.w / 2) * 500) / 1000, 3);
    expect(y).toBeCloseTo(((WINDOW.y + WINDOW.h / 2 - 148.5) * 500) / 1000, 3);
  });
  it('is at scale: 20 m by 40 m is 40 mm by 80 mm at 1:500', () => {
    const d = planPage(sheet({ data: null })).match(new RegExp(`<path d="M([^"]+)Z"[^>]*stroke-width="${FAINT.parcelWidth}"`))![1];
    const pts = d.split('L').map((p) => p.trim().split(' ').map(Number));
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(40, 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(80, 1);
  });
  it('says what is missing and never draws a hole as empty ground', () => {
    expect(planPage(sheet({ data: null }))).toContain('Fond non récupéré : bâtiments, rues, eau. À dessiner sur place.');
    expect(planPage(sheet())).not.toContain('Fond non récupéré');
  });
  it('prints nothing dark inside the plan, whatever is missing', () => {
    const lost = { ok: false, error: 'x' };
    for (const d of [data, null, { ...data, from: 'topo' }, { ...data, houses: lost, buildings: lost }] as (Ground | null)[]) {
      const svg = planPage(sheet({ data: d }));
      const inside = svg.slice(svg.indexOf('<g clip-path'), svg.indexOf('</g>'));
      for (const [, c] of inside.matchAll(/(?:fill|stroke)="(#[0-9a-f]+)"/g)) expect(parseInt(c.slice(1, 3), 16) / 255, c).toBeGreaterThanOrEqual(0.72);
      for (const l of letters(svg.replace(inside, ''))) expect(l.y > WINDOW.y + WINDOW.h || l.y + l.h < WINDOW.y + 0.3, l.t).toBe(true);
    }
  });
  it('repeats the street names in dark, keeps house numbers apart, says when two sources can be offset', () => {
    const svg = planPage(sheet());
    expect(svg.replace(/\u00a0/g, ' ')).toContain('Rues du plan : Avenue Parmentier');
    expect(svg).toContain('>93 bis<');
    expect(svg).not.toContain('>95<');
    expect(svg).not.toContain('d’avion');
    expect(planPage(sheet({ data: { ...data, from: 'topo' } as Ground }))).toContain(OFFSET);
  });
  it('reads only house numbers that can be on a door', () => {
    const f = (numero: unknown, rep: unknown = '', c: unknown = [2.38, 48.856]) => ({ geometry: { type: 'Point', coordinates: c }, properties: { numero, rep } });
    const got = toHouses([f('3'), f('3'), f('12', 'bis'), f('5012'), f('0'), f('<b>'), f('7', '<i>'), f('8', '', ['a', 1]), { geometry: null, properties: {} }], makeFrame(2.38, 48.856));
    expect(got.map((h) => h.text)).toEqual(['3', '12 bis', '7']);
  });
  it('keeps lines and tables of the back above its foot', () => {
    const svg = questionsPage(sheet());
    const ys = [...svg.matchAll(/M14 ([\d.]+)h182/g)].map((m) => +m[1]);
    expect(ys.filter((y) => y > 270)).toHaveLength(0);
    expect(svg).toContain('dos de la feuille 1');
  });
  it('prints the ground in pale greys only', () => {
    for (const c of [FAINT.building, FAINT.edge, FAINT.parcel, FAINT.grid!, FAINT.names, FAINT.water]) expect(parseInt(c.slice(1, 3), 16) / 255).toBeGreaterThanOrEqual(0.72);
  });
  it('chooses a scale that holds the parcel, and squares of 15 mm or more', () => {
    expect(suitedScale([box(5, 5)])).toBe(200);
    expect(suitedScale([box(80, 60)])).toBe(1000);
    expect(suitedScale([box(9000, 60)])).toBe(5000);
    for (const s of SHEET_SCALES) expect((gridStep(s) * 1000) / s).toBeGreaterThanOrEqual(15);
    expect(fitScale({ w: 100, h: 100 }, [box(70, 10)], [500, 1000])).toBe(1000);
    expect(viewOf({ w: 182, h: 202 }, 1000)).toEqual({ x0: -91, y0: -101, x1: 91, y1: 101 });
  });
  it('escapes what was typed, and has questions that stay in the page', () => {
    const bad = '</svg><script>alert(1)</script>';
    for (const svg of [planPage(sheet({ place: bad })), questionsPage({ place: bad, parcelId: 'X' }), pagesHtml([], bad, 210, 297)]) expect(svg).not.toContain('<script');
    for (const l of letters(questionsPage(sheet()))) expect(l.x + l.w <= 200 && l.y + l.h < 290, l.t).toBe(true);
    expect(pagesHtml(['<svg/>', '<svg/>'], 'x', 420, 297)).toContain('@page{size:420mm 297mm;margin:0}');
  });
});
