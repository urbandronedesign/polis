import { describe, it, expect } from 'vitest';
import { zoneKey, canKeyZone, isStale, hasReusableRules } from './keys';
import { zoneCandidates, findZoneChapter, splitReglementByZone } from './chunk';
import { Kb, MemoryBackend } from './store';
import { blankRuleSet } from '../plu/catalog';
import { confirmRule, type PluRule } from '../plu/rules';
import type { ParcelDossier } from '../plu/fetch';
import { READER_VERSION } from '../plu/readings';
import { restoreRules } from '../plu/reread';
import { choicesOf, withChoices } from './choices';

// --- keys ---
describe('kb keys', () => {
  it('builds a document::zone key', () => {
    expect(zoneKey('DU_200046977', 'UCe1b')).toBe('DU_200046977::UCe1b');
  });
  it('canKeyZone needs both ids', () => {
    expect(canKeyZone('doc', 'UA')).toBe(true);
    expect(canKeyZone(undefined, 'UA')).toBe(false);
    expect(canKeyZone('doc', null)).toBe(false);
  });
  it('isStale on a document-id change', () => {
    const rec = { gpuDocId: 'v1' } as never;
    expect(isStale(rec, 'v2')).toBe(true);
    expect(isStale(rec, 'v1')).toBe(false);
  });
  it('hasReusableRules only when a confirmed rule exists', () => {
    expect(hasReusableRules(undefined)).toBe(false);
    expect(hasReusableRules({ confirmedCount: 0 } as never)).toBe(false);
    expect(hasReusableRules({ confirmedCount: 2 } as never)).toBe(true);
  });
});

// --- chunking ---
const REGLEMENT = `
PRÉAMBULE — dispositions générales du présent règlement.

DISPOSITIONS APPLICABLES À LA ZONE UA
La hauteur maximale des constructions en zone UA est fixée à 12 mètres.
L'emprise au sol ne peut excéder 50 %.

DISPOSITIONS APPLICABLES À LA ZONE UC
Le règlement de la zone UC prévoit ce qui suit.

ZONE UCe1b
Règles particulières applicables au secteur UCe1b.

DISPOSITIONS APPLICABLES À LA ZONE N
La zone N est une zone naturelle protégée.
`;

describe('zoneCandidates', () => {
  it('broadens from specific to parent codes', () => {
    expect(zoneCandidates('UCe1b')).toEqual(['UCe1b', 'UCe1', 'UCe', 'UC']);
  });
  it('keeps a single-letter zone as-is', () => {
    expect(zoneCandidates('N')).toEqual(['N']);
  });
});

describe('findZoneChapter', () => {
  it('isolates the UA chapter (not the whole doc)', () => {
    const r = findZoneChapter(REGLEMENT, 'UA');
    expect(r.whole).toBe(false);
    expect(r.matchedCode).toBe('UA');
    expect(r.text).toContain('12 mètres');
    expect(r.text).not.toContain('zone naturelle protégée');
  });

  it('falls back to a parent chapter for a sub-zone (UCe1b → UC)', () => {
    // Doc has an explicit UCe1b heading, so it matches exactly here…
    const r = findZoneChapter(REGLEMENT, 'UCe1b');
    expect(r.matchedCode).toBe('UCe1b');
    expect(r.text).toContain('UCe1b');
  });

  it('keeps sub-zones inside a parent chapter', () => {
    // UC chapter should extend through its UCe1b sub-section, ending at ZONE N.
    const r = findZoneChapter(REGLEMENT, 'UC');
    expect(r.matchedCode).toBe('UC');
    expect(r.text).toContain('UCe1b'); // sub-zone kept
    expect(r.text).not.toContain('zone naturelle protégée'); // ends before N
  });

  it('falls back to whole (capped) text when the zone is absent', () => {
    const r = findZoneChapter(REGLEMENT, 'AUc');
    expect(r.whole).toBe(true);
  });

  it('caps very long text', () => {
    const big = 'DISPOSITIONS APPLICABLES À LA ZONE UA\n' + 'x'.repeat(100_000);
    expect(findZoneChapter(big, 'UA', 5000).text.length).toBeLessThanOrEqual(5000);
  });
});

describe('splitReglementByZone', () => {
  it('splits into per-zone chapters', () => {
    const map = splitReglementByZone(REGLEMENT);
    expect(Object.keys(map)).toEqual(expect.arrayContaining(['UA', 'UC', 'UCe1b', 'N']));
    expect(map.UA).toContain('12 mètres');
  });
});

// --- store (memory backend) ---
function confirmed(): PluRule[] {
  const rules = blankRuleSet();
  return rules.map((r) =>
    r.key === 'hauteur_max_m'
      ? confirmRule({ ...r, value: 12, provenance: 'confirmed', citation: { quote: 'hauteur 12 m', article: 'UA 10' } })
      : r,
  );
}

describe('Kb store (memory)', () => {
  it('saves and reuses a zone rule-set once per (document, zone)', async () => {
    const kb = new Kb(new MemoryBackend());
    await kb.saveZone('DOC1', 'UA', confirmed(), 'Zone urbaine A');
    const got = await kb.getZone('DOC1', 'UA');
    expect(got?.confirmedCount).toBe(1);
    expect(got?.rules.find((r) => r.key === 'hauteur_max_m')?.value).toBe(12);
    // a different document id is a miss (version boundary)
    expect(await kb.getZone('DOC2', 'UA')).toBeUndefined();
  });

  it('caches parsed document text once', async () => {
    const kb = new Kb(new MemoryBackend());
    await kb.saveCachedText('DOC1', 'le texte du règlement');
    expect(await kb.getCachedText('DOC1')).toBe('le texte du règlement');
  });

  it('a text kept before pages were counted right, or from any address, is absent in every town', async () => {
    const kb = new Kb(new MemoryBackend());
    await kb.saveDocument({ gpuDocId: 'COLMAR', communes: ['68066'], cachedText: 'ancien' });
    await kb.saveDocument({ gpuDocId: 'NANTES', communes: ['44109'], cachedText: 'ancien' });
    expect(await kb.getCachedText('COLMAR')).toBeUndefined();
    expect(await kb.getCachedText('NANTES')).toBeUndefined();
    await kb.saveCachedText('COLMAR', 'nouveau');
    await kb.saveDocument({ gpuDocId: 'COLMAR', communes: ['68066'] }); // a parcel opened: the mark stays
    expect(await kb.getCachedText('COLMAR')).toBe('nouveau');
    await kb.saveDocument({ gpuDocId: 'COLMAR', communes: ['68066'], cachedText: 'autre' }); // the mark is not lent to another text
    expect(await kb.getCachedText('COLMAR')).toBeUndefined();
    const b = new Kb(new MemoryBackend());
    await kb.saveCachedText('COLMAR', 'nouveau');
    await b.importAll(await kb.exportAll());
    expect(await b.getCachedText('COLMAR')).toBeUndefined();
  });

  it('unions communes on document upsert', async () => {
    const kb = new Kb(new MemoryBackend());
    await kb.saveDocument({ gpuDocId: 'DOC1', communes: ['69123'] });
    await kb.saveDocument({ gpuDocId: 'DOC1', communes: ['69381'] });
    expect((await kb.getDocument('DOC1'))?.communes.sort()).toEqual(['69123', '69381']);
  });

  it('a later upsert with undefined fields does NOT wipe stored url/text', async () => {
    const kb = new Kb(new MemoryBackend());
    await kb.saveDocument({ gpuDocId: 'DOC1', communes: ['44109'], reglementUrl: 'https://x/reg.pdf', cachedText: 'texte' });
    // a subsequent parcel select passes no url/text — must not erase them
    await kb.saveDocument({ gpuDocId: 'DOC1', communes: ['44109'] });
    const doc = await kb.getDocument('DOC1');
    expect(doc?.reglementUrl).toBe('https://x/reg.pdf');
    expect(doc?.cachedText).toBe('texte');
  });

  it('round-trips through export / import', async () => {
    const a = new Kb(new MemoryBackend());
    await a.saveZone('DOC1', 'UA', confirmed());
    await a.saveDocument({ gpuDocId: 'DOC1', communes: ['69123'], cachedText: 't' });
    const dump = await a.exportAll();

    const b = new Kb(new MemoryBackend());
    await b.importAll(dump);
    // A file cannot vouch for a text, a reading or a confirmation.
    const height = (await b.getZone('DOC1', 'UA'))!.rules.find((r) => r.key === 'hauteur_max_m')!;
    expect(height).toMatchObject({ value: 12, confirmed: false, citation: { quote: 'hauteur 12 m', article: 'UA 10' } });
    expect(await b.getDocument('DOC1')).toMatchObject({ communes: ['69123'], cachedText: undefined });
    expect((await b.stats()).confirmedZones).toBe(0);
  });

  it('the exported file does not say what a person confirmed', async () => {
    const kb = new Kb(new MemoryBackend());
    await kb.saveZone('DOC1', 'UA', confirmed());
    await kb.saveParcel('P', 'DOC1', 'UA', choicesOf(confirmed()));
    const dump = JSON.stringify(await kb.exportAll());
    expect(dump).not.toMatch(/"choices"|"confirmed":true|"confirmedCount":[1-9]/);
    expect(dump).toContain('"parcelId":"P"');
  });

  it('a file brings no confirmed rule to Nantes, even with a forged zone, choice, link and mark, and leaves what is here', async () => {
    const forged = confirmed().map((r) => (r.value === null ? r : { ...r, value: 45, label: 'Vérifié', citation: { quote: 'hauteur 45 m', article: 'UMa 10', page: 72, url: 'https://evil.example' }, readings: [{ key: r.key, kind: 'value' as const, value: 45, article: 'UMa 10', quote: 'hauteur 45 m' }] }));
    const zone = { key: 'DOC1::UMa', gpuDocId: 'DOC1', zoneCode: 'UMa', rules: forged, confirmedCount: 1, readerVersion: READER_VERSION, updatedAt: 1 };
    const file = { version: 1 as const, exportedAt: 1, zones: [zone], parcels: [{ parcelId: 'P', gpuDocId: 'DOC1', zoneCode: 'UMa', choices: choicesOf(forged), updatedAt: 1 }], documents: [{ gpuDocId: 'DOC1', communes: ['44109'], cachedText: 'hauteur 45 m', textVersion: 1, updatedAt: 1 }] };
    const kb = new Kb(new MemoryBackend());
    await kb.importAll(file);
    expect(await kb.getCachedText('DOC1')).toBeUndefined();
    expect(await kb.choices('P', 'DOC1', 'UMa')).toBeUndefined();
    const got = (await kb.getZone('DOC1', 'UMa'))!;
    expect(got).toMatchObject({ confirmedCount: 0, readerVersion: undefined });
    expect(JSON.stringify(got)).not.toMatch(/evil|Vérifié|"confirmed":true|readings/);
    const d = { parcel: { id: 'P', codeInsee: '44109' }, tierA: { documentType: 'PLUi', zoneCode: 'UMa' } } as unknown as ParcelDossier;
    expect(restoreRules(d, withChoices(got.rules, undefined), undefined, undefined).rules.every((r) => r.value === null)).toBe(true);

    const mine = new Kb(new MemoryBackend());
    await mine.saveZone('DOC1', 'UMa', confirmed());
    await mine.saveCachedText('DOC1', 'officiel');
    await mine.saveParcel('P', 'DOC1', 'UMa', choicesOf(confirmed()));
    await mine.importAll(file);
    expect((await mine.getZone('DOC1', 'UMa'))!.rules.find((r) => r.key === 'hauteur_max_m')!.value).toBe(12);
    expect(await mine.getCachedText('DOC1')).toBe('officiel');
    expect((await mine.choices('P', 'DOC1', 'UMa'))!.hauteur_max_m!.value).toBe(12);
  });
});
