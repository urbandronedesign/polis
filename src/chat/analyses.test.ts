import { readFileSync } from 'node:fs';
import { offerShown, type Shown } from '../document/facts';
import type { ParcelDossier } from '../plu/fetch';
import { ANALYSES } from './analyses';
import { connectPolis } from './mcp';
import { AGREED, forgetShares, mayShare, share } from './share';
import { createTools, type AppContext } from './tools';

const ctx = (over: Partial<AppContext> = {}): AppContext => ({
  dossier: () => ({ parcel: { id: 'AB 12', codeInsee: '75111' } }) as unknown as ParcelDossier, site: () => null, workshop: () => null,
  reglementText: async () => undefined, geocode: async () => [], openParcel: async () => {}, approve: async () => false, ...over,
});
const run = async (name: string, args = {}, over: Partial<AppContext> = {}) => (await connectPolis(createTools(ctx(over)))).call(name, args, new AbortController().signal);

it('names the analyses as the workshop does', () => {
  const host = readFileSync('src/analysis/host.ts', 'utf8');
  const there = [...host.matchAll(/\{ id: '([^']+)', group: '([^']+)', title: '([^']+)'/g)].map(([, id, group, title]) => ({ id, group, title }));
  expect(ANALYSES.map(({ id, group, title }) => ({ id, group, title }))).toEqual(there);
});

it('says what is not calculated yet, and where to begin it', async () => {
  const r = await run('resultats_analyses', { analyse: 'forme' });
  expect(r.text).toContain('pas encore calculé');
  expect(r.text).toContain('Mesurer les îlots');
});

it('hands over results with source, date and kind, and nothing of the PLU', async () => {
  const items: Shown[] = [
    { id: 'forme-ilot', title: 'La forme du quartier', text: 'L’îlot a 60 % de sol couvert.', kind: 'calcul', source: 'Calcul de Polis', date: '2026-12-27' },
    { id: 'zone', title: 'Zone du PLU', text: 'Hauteur maximale 12 m.', kind: 'officiel', source: 'GPU' },
  ];
  const stop = offerShown((id) => (id === 'AB 12' ? items : []));
  const r = await run('resultats_analyses');
  stop();
  expect(JSON.parse(r.text).resultats).toEqual([expect.objectContaining({ constat: 'L’îlot a 60 % de sol couvert.', source: 'Calcul de Polis', date: '2026-12-27', nature: expect.stringContaining('calculé') })]);
  expect(r.text).not.toContain('12 m');
});

describe('the student’s own words', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('leave without names, and without what is held back', async () => {
    const { fieldPart } = await import('../fielddata/part');
    kept.set(fieldPart.slot('AB 12'), JSON.stringify({ layers: [], items: [
      { id: 'a1', kind: 'note', title: 'Cour', text: 'Zoé trouve la cour calme.', author: 'Zoé Martin', tags: {} },
      { id: 'a2', kind: 'note', title: 'Secret', text: 'À ne pas partager.', hidden: true, tags: {} },
      { id: 'a3', kind: 'entretien', title: 'Voisine', text: 'Sans accord.', tags: {} },
    ] }));
    const r = await run('releve_et_synthese', {}, { mine: () => true });
    expect(r.text).toContain('trouve la cour calme');
    for (const no of ['Zoé', 'Martin', 'Secret', 'À ne pas partager.', 'Voisine', 'Sans accord']) expect(r.text, no).not.toContain(no);
    expect(JSON.parse(r.text).notes_gardees_non_transmises).toBe(2);
  });

  it('do not leave while nobody has said whose project it is', async () => {
    expect((await run('releve_et_synthese')).failed).toBe(true);
    expect((await run('releve_et_synthese', {}, { mine: () => false })).failed).toBe(true);
  });

  it('go to the internet only once agreed, place by place', () => {
    expect(mayShare('ollama here Ollama')).toBe(true);
    expect(mayShare('anthropic internet https://a.example')).toBe(false);
    share('anthropic internet https://a.example');
    expect(mayShare('anthropic internet https://a.example')).toBe(true);
    expect(mayShare('cloud internet https://b.example')).toBe(false);
    kept.set(AGREED, '["Anthropic","Anthropic + fichiers"]');
    forgetShares();
    expect(mayShare('anthropic internet https://a.example')).toBe(false);
    expect(kept.has(AGREED)).toBe(false);
  });
});
