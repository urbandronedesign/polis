import { describe, expect, it } from 'vitest';
import type { ParcelDossier } from '../plu/fetch';
import type { PluRule } from '../plu/rules';
import type { SiteData } from '../site/site';
import type { ThemeMap } from '../context/theme';
import { GROUPS as SHEETS } from '../context/themes';
import { makeFrame, signedArea, type Pt } from '../volume/frame';
import { sunriseBearing, toward } from './around';
import { capture, onPaper, readPath } from './capture';
import { factsOf, ruleState } from './facts';
import { flattened, outline, shareOf, toPolys, merged } from './geometry';
import { parts, planFactRef, planKey, ref, riskRef, stepOf, stopKey } from './links';
import { blankDrawing, settled, square, toggled } from './model';
import { shortened, svgOf, textPicture } from './pictures';
import { heightClasses, linesOf, storeys, written } from './plu';
import { creditOf, defaults, LAYERS } from './registry';
import { byDash, shapesOf } from './render';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Pt[], holes: [] as Pt[][] });
const size = (polys: { ring: Pt[]; holes: Pt[][] }[]) => polys.reduce((s, p) => s + Math.abs(signedArea(p.ring)) - p.holes.reduce((h, r) => h + Math.abs(signedArea(r)), 0), 0);
const frame = makeFrame(2.38, 48.86);

describe('registry', () => {
  it('shows every themed sheet, once', () => {
    const ids = LAYERS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of SHEETS.flatMap((g) => g.maps).filter((x) => x.id !== 'arbres-paris')) expect(ids).toContain(m.id);
    // Drawn by species on the live map.
    expect(ids).toContain('arbres');
  });
  it('starts without a coloured surface, and keeps the Paris layers in Paris', () => {
    for (const code of ['75111', '44109']) expect(LAYERS.filter((l) => defaults(code).includes(l.id) && l.slot === 'surface')).toEqual([]);
    expect(defaults('75111')).toContain('plu-filets');
    expect(defaults('44109')).not.toContain('plu-filets');
  });
  it('gives every layer a source and a failure message', () => {
    for (const l of LAYERS) { expect(l.source.length, l.id).toBeGreaterThan(5); expect(l.missing, l.id).toMatch(/non récupér|ne répond/i); }
  });
  it('credits the producers, Paris only in Paris', () => {
    expect(creditOf('Ville de Paris, PLU ; Géorisques', '44109')).toEqual(['Géorisques']);
    expect(creditOf('© contributeurs OpenStreetMap, ODbL.', '44109')).toEqual(['OpenStreetMap']);
    expect(creditOf('Nouvelle source, 2027', '44109')).toEqual(['Nouvelle source']);
  });
});

describe('model', () => {
  const all = [{ id: 'a', slot: 'surface' as const }, { id: 'b', slot: 'surface' as const }, { id: 'c' }];
  it('keeps one surface at a time', () => {
    expect(toggled(['a', 'c'], 'b', all)).toEqual(['c', 'b']);
    expect(toggled(['c', 'b'], 'b', all)).toEqual(['c']);
  });
  it('an answer with nothing in it is empty, not ready', () => {
    const at = new Date();
    expect(settled({ drawing: blankDrawing(), at }).is).toBe('empty');
    expect(settled({ drawing: { ...blankDrawing(), dots: [{ at: [0, 0], color: '#000000', r: 3, ring: '#ffffff' }] }, at }).is).toBe('ready');
  });
});

describe('geometry', () => {
  it('never lays a veil over a veil: later fills hide earlier ones', () => {
    const got = flattened([{ color: '#aa0000', polys: [box(0, 0, 10, 10)] }, { color: '#00aa00', polys: [box(5, 0, 15, 10)] }], square(100));
    expect(got.map((f) => Math.round(size(f.polys)))).toEqual([50, 100]);
  });
  it('hatching alone hides nothing', () => {
    const got = flattened([{ color: '#aa0000', polys: [box(0, 0, 10, 10)] }, { color: null, hatch: { color: '#000000', kind: 'dots' }, polys: [box(0, 0, 10, 10)] }], square(100));
    expect(got.map((f) => Math.round(size(f.polys)))).toEqual([100, 100]);
  });
  it('keeps holes', () => {
    const ring = { ring: box(0, 0, 10, 10).ring, holes: [box(3, 3, 7, 7).ring] };
    expect(size(toPolys(merged([ring])))).toBeCloseTo(84);
  });
  it('draws no limit where only the frame cuts the shape', () => {
    expect(outline([box(-500, -500, 500, 500)], square(100))).toEqual([]);
    const cut = outline([box(0, -500, 500, 500)], square(100));
    expect(cut).toHaveLength(1);
    expect(cut[0].every(([x]) => Math.abs(x) < 0.1)).toBe(true);
  });
  it('measures the share of the square', () => expect(shareOf([box(0, 0, 500, 500)], square(100))).toBeCloseTo(0.25));
});

describe('capture', () => {
  const sheet = (body: (t: Parameters<ThemeMap['draw']>[1]) => string): ThemeMap => ({
    id: 'x', title: 'X', legend: 'L', source: 'S', missing: 'M', load: async () => null,
    draw: (_d, t) => ({ body: body(t), rows: [{ c: { id: 'a', label: 'A', fill: '#ff0000' }, value: '1' }], total: 'T', notes: ['N'] }),
  });
  it('gives back the shapes, colours, legend and notes of a sheet', () => {
    const d = capture(sheet((t) => `<g fill="#ff0000" opacity=".5"><path d="${t.path([box(0, 0, 10, 10)])}"/></g><path d="${t.line([[0, 0], [5, 5]])}" fill="none" stroke="#0000ff" stroke-width="2"/><circle cx="1" cy="-2" r="1" fill="#00ff00"/>`), null, square(50), 2000);
    expect(d.fills).toEqual([{ color: '#ff8080', polys: [box(0, 0, 10, 10)] }]);
    expect(d.strokes[0]).toMatchObject({ color: '#0000ff', width: 3.6, lines: [[[0, 0], [5, 5]]] });
    expect(d.dots[0].at).toEqual([1, 2]);
    expect(d).toMatchObject({ legend: 'L', total: 'T', notes: ['N'] });
  });
  it('leaves out the groups it is told to', () => {
    expect(capture(sheet((t) => `<g id="noms"><path d="${t.path([box(0, 0, 1, 1)])}" fill="#000000"/></g>`), null, square(50), 2000, ['noms']).fills).toEqual([]);
  });
  it('refuses a drawing it does not know rather than losing a part of it', () => {
    expect(() => capture(sheet(() => '<ellipse rx="3" ry="2"/>'), null, square(50), 2000)).toThrow();
    expect(() => readPath('M0 0C1 1 2 2 3 3')).toThrow();
  });
  it('reads relative paths, north up', () => expect(readPath('M1 1h2v3')).toEqual([[[1, -1], [3, -1], [3, -4]]]));
  it('mixes a veil with paper', () => expect(onPaper('#000000', 0.5)).toBe('#808080'));
});

describe('PLU', () => {
  it('orders plain numbers and leaves any other text of the plan as it is', () => {
    expect(written('20.5')).toBe(20.5);
    expect(written('R+1+C')).toBeNull();
    const c = heightClasses(['31 m', '16', 'voir plan', '16']);
    expect(c.map((x) => x.label)).toEqual(['« 16 »', '« 31 m »', '« voir plan »']);
    expect(c.map((x) => !!x.unknown)).toEqual([false, false, true]);
  });
  it('orders storeys as storeys: "R+1+C" is a height, not a missing one', () => {
    expect([storeys('R+3+C'), storeys('R+12+A'), storeys('R+C'), storeys('R'), storeys('31 m'), storeys('Rue')]).toEqual([3, 12, 0, 0, null, null]);
    const c = heightClasses(['R+3+C', 'R+10+C', 'R+1+C', '???']);
    expect(c.map((x) => [x.id, !!x.unknown])).toEqual([['R+1+C', false], ['R+3+C', false], ['R+10+C', false], ['???', true]]);
    expect(new Set(c.map((x) => x.fill)).size).toBe(4);
    // Two notations of one level: same tone, another motif.
    const [a, b] = heightClasses(['R+2+A', 'R+2+C']);
    expect(a.fill).toBe(b.fill);
    expect(a.hatch).not.toEqual(b.hatch);
  });
  it('never puts storeys and metres on one scale, and knows a maximum from a height', () => {
    const c = heightClasses(['<24', 'R+1+C', '25 m', 'R+6+C']);
    expect(c.some((x) => x.unknown)).toBe(false);
    expect(c.map((x) => x.id)).toEqual(['R+1+C', 'R+6+C', '<24', '25 m']);
    // Each notation has a motif of its own, so that equal tones are not read as equal heights.
    expect(new Set(c.map((x) => x.hatch?.kind ?? 'uni')).size).toBe(3);
    expect(c[0].hatch).toBeUndefined();
  });
  it('keeps the lines that polygons leave out', () => {
    expect(linesOf({ type: 'LineString', coordinates: [[2.38, 48.86], [2.381, 48.86]] }, frame)[0]).toHaveLength(2);
    expect(linesOf({ type: 'Polygon', coordinates: [] }, frame)).toEqual([]);
  });
});

describe('links with the panel', () => {
  it('goes back to the name the GPU gives', () => {
    expect(planKey('Hauteur (R+1+C) — 12 % de la parcelle')).toBe('Hauteur (R+1+C)');
    expect(planKey('EBC — < 1 % de la parcelle')).toBe('EBC');
    expect(planKey('Voie — en limite de parcelle')).toBe('Voie');
    expect(planKey('A — B')).toBe('A — B');
  });
  it('keeps keys that hold a #', () => expect(parts(ref('plu-zones', 'U#1'))).toEqual({ layer: 'plu-zones', key: 'U#1' }));
  it('finds the layer of a fact or a risk, or says there is none', () => {
    expect(planFactRef('Plafond des hauteurs')).toBe('plu-hauteurs#hauteur');
    expect(planFactRef('Espace boisé classé (EBC)')).toBe('plu-paris#plub_ebc');
    expect(planFactRef('Autre chose')).toBeUndefined();
    expect(riskRef('Inondation par remontées de nappe naturelles')).toBe('inondation-nappe#');
    expect(riskRef('Tassements différentiels')).toBe('sol-carrieres#');
    expect(riskRef('Radon')).toBeUndefined();
    const ids = LAYERS.map((l) => l.id);
    for (const r of ['Inondation', 'Mouvement de terrain', 'Retrait-gonflement des argiles', 'Pollution des sols', 'Risque industriel']) expect(ids).toContain(parts(riskRef(r)!).layer);
  });
  it('knows which layers the panel tells about', () => {
    expect(stepOf('plu-zones')).toBe('rules');
    expect(stepOf('arrets-proches')).toBe('site');
    expect(stepOf('bati-hauteurs')).toBeNull();
    expect(stopKey({ name: 'Voltaire', kind: 'subway' })).toBe('subway|Voltaire');
  });
});

describe('facts', () => {
  const rule = (r: Partial<PluRule>): PluRule => ({ key: 'ces', label: 'CES', tier: 'B', value: null, provenance: 'undetermined', confirmed: false, ...r });
  const dossier = { parcel: { codeInsee: '44109' }, rules: [rule({ value: 0.5, provenance: 'confirmed', confirmed: true }), rule({ value: 12, provenance: 'confirmed' }), rule({})], tierA: { isRnu: false, documentType: 'PLU' } } as unknown as ParcelDossier;
  const site = { sun: { winterSolsticeNoonAltitudeDeg: 18, summerSolsticeNoonAltitudeDeg: 65 }, topography: null, risks: { risks: [] }, environment: null, transport: null } as unknown as SiteData;
  const get = (id: string, s: SiteData | null, lost = false) => factsOf(dossier, s, lost).find((f) => f.id === id)!;

  it('only a rule the user confirmed counts as one', () => {
    expect(dossier.rules.map(ruleState)).toEqual(['retenue', 'a-confirmer', 'non-determinee']);
    expect(get('regles', site).value).toBe('1 sur 3');
    expect(ruleState(rule({ value: 3, provenance: 'assumption', confirmed: true }))).toBe('non-determinee');
  });
  it('waiting, failed and nothing there are three different answers', () => {
    expect(get('relief', null).state).toBe('loading');
    expect(get('relief', null, true).state).toBe('missing');
    expect(get('relief', site).state).toBe('missing');
    expect(get('risques', site).state).toBe('none');
    expect(get('risques', { ...site, risks: null } as SiteData).state).toBe('missing');
    expect(get('vent', site).state).toBe('loading');
    expect(get('climat', { ...site, climate: { kind: 'none' } } as unknown as SiteData).state).toBe('uncovered');
  });
  it('says the ground each one applies to', () => {
    expect(get('risques', site).scope).toBe('Commune');
    expect(get('vent', site).scope).toBe('Secteur');
  });
});

describe('sun and drawing', () => {
  it('puts sunrise north of east in June and south of east in December', () => {
    expect(sunriseBearing(48.86, 6)!).toBeCloseTo(53, 0);
    expect(sunriseBearing(48.86, 12)!).toBeCloseTo(127, 0);
    expect(sunriseBearing(80, 6)).toBeNull();
    expect(toward(90, 10)[0]).toBeCloseTo(10);
  });
  it('groups strokes by dash and keeps their order', () => {
    const s = (dash?: number[]) => ({ color: '#000000', width: 1, opacity: 1, lines: [], dash });
    expect(byDash([s(), s([2, 1]), s()]).map((g) => g.own.map((x) => x.order))).toEqual([[0, 2], [1]]);
  });
  it('finds what a panel row points at, hidden outlines only on request', () => {
    const d = { ...blankDrawing(), strokes: [{ color: '#000000', width: 0, opacity: 0, lines: [[[0, 0], [1, 1]] as Pt[]], key: 'k' }] };
    expect(shapesOf(d, 'k', frame)).toHaveLength(1);
    expect(shapesOf(d, 'k', frame, false)).toEqual([]);
  });
  it('escapes text and shortens at a word', () => {
    expect(svgOf(textPicture('A & <B>'))).not.toContain('<B>');
    expect(shortened('Périmètre des abords du château', 20).length).toBeLessThanOrEqual(20);
  });
});
