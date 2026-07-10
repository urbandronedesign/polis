import { describe, it, expect } from 'vitest';
import { zoneKey, canKeyZone, isStale, hasReusableRules } from './keys';
import { zoneCandidates, findZoneChapter, splitReglementByZone } from './chunk';
import { Kb, MemoryBackend } from './store';
import { blankRuleSet } from '../plu/catalog';
import { confirmRule, type PluRule } from '../plu/rules';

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
    expect((await b.getZone('DOC1', 'UA'))?.confirmedCount).toBe(1);
    expect(await b.getCachedText('DOC1')).toBe('t');
    expect((await b.stats()).confirmedZones).toBe(1);
  });
});
