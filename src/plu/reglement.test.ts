import { describe, expect, it } from 'vitest';
import { blankRuleSet } from './catalog';
import type { ParcelDossier } from './fetch';
import { PAGE_BREAK } from './pdfText';
import { isUnreadPsmv, PSMV_MESSAGE } from './psmv';
import { reglementReader, type Desk } from './reglement';
import type { DocumentType } from './trust';

const text = (zone: string, m: number) => `DISPOSITIONS APPLICABLES À LA ZONE ${zone}\n${PAGE_BREAK}ARTICLE ${zone} 10 - HAUTEUR MAXIMALE DES CONSTRUCTIONS
La hauteur maximale des constructions est fixée à ${m} mètres au faîtage.\n${'Texte du règlement. '.repeat(200)}`;
const dossier = (id: string, zoneCode: string, documentType: DocumentType = 'PLU', codeInsee = '44109'): ParcelDossier => ({
  parcel: { id, codeInsee, geometry: { type: 'Polygon', coordinates: [] } } as unknown as ParcelDossier['parcel'],
  terrainAreaM2: 1, geometryAreaM2: 1,
  tierA: { documentType, zoneCode, gpuDocId: `doc-${id}`, prescriptions: [], servitudes: [], isRnu: false, citation: { quote: 'z', url: 'https://example.org/r.pdf' } },
  rules: blankRuleSet(),
});

function app(first: ParcelDossier, over: Partial<Desk> = {}) {
  const log: string[] = [];
  const said: string[] = [];
  let open: ParcelDossier | null = first;
  const desk: Desk = {
    current: () => open, cachedText: async () => undefined, docBase: () => undefined,
    saveText: (id) => log.push(`text ${id}`), saveUrl: (id) => log.push(`url ${id}`),
    fromGpu: async () => ({ text: text('UA', 12) }), fromUrl: async () => ({ text: text('UA', 12) }),
    box: (t) => log.push(`box ${t.slice(0, 12)}`), say: (m) => said.push(m), changed: () => log.push('rules'), ...over,
  };
  return { reader: reglementReader(desk), log, said, switchTo: (d: ParcelDossier | null) => { open = d; log.length = 0; } };
}
const height = (d: ParcelDossier) => d.rules.find((r) => r.key === 'hauteur_max_m')?.readings?.map((r) => r.value);

describe('another parcel is opened during a download', () => {
  const ways: [string, 'fetchFromGpu' | 'fetchFromUrl', 'fromGpu' | 'fromUrl' | 'cachedText'][] = [
    ['the GPU answers late', 'fetchFromGpu', 'fromGpu'], ['the address answers late', 'fetchFromUrl', 'fromUrl'],
    ['the kept text comes late (GPU)', 'fetchFromGpu', 'cachedText'], ['the kept text comes late (address)', 'fetchFromUrl', 'cachedText'],
  ];
  for (const [name, action, wait] of ways) {
    for (const answer of ['text', 'nothing'] as const) {
      it(`${name}, with ${answer}: nothing saved, nothing shown, neither parcel changed`, async () => {
        const a = dossier('A', 'UA');
        const b = dossier('B', 'UA'); // same zone name in another town: the text would be read without a complaint
        let release!: () => void;
        const late = new Promise<void>((r) => { release = r; });
        const t = answer === 'text' ? text('UA', 12) : null;
        const { reader, log, said, switchTo } = app(a, { [wait]: async () => { await late; return wait === 'cachedText' ? t ?? undefined : { text: t }; } });
        const running = reader[action]();
        await Promise.resolve(); await Promise.resolve();
        switchTo(b);
        release();
        await running;
        expect({ log, said, a: height(a), b: height(b) }).toEqual({ log: [], said: [], a: undefined, b: undefined });
      });
    }
  }
  it('the same parcel still open is read, and its text kept under its own document', async () => {
    const a = dossier('A', 'UA');
    const { reader, log, said } = app(a);
    await reader.fetchFromGpu();
    expect(height(a)).toEqual([12]);
    expect(log).toContain('text doc-A');
    expect(said).toEqual([]);
  });
});

describe('the local model answers after minutes', () => {
  it('for a parcel closed since: nothing changes; for the open one its rules do', async () => {
    const a = dossier('A', 'UA');
    const b = dossier('B', 'UA');
    const { reader, log, switchTo } = app(a);
    let seen: boolean | undefined;
    await reader.extract(async (_, open) => { switchTo(b); seen = open(); return [{ ...a.rules[0], value: 1 }]; });
    expect({ seen, log, a: a.rules.length, b: b.rules.length }).toEqual({ seen: false, log: [], a: blankRuleSet().length, b: blankRuleSet().length });
    await reader.extract(async () => [{ ...b.rules[0], value: 1 }]);
    expect(b.rules).toHaveLength(1);
    expect(log).toEqual(['rules']);
  });
});

describe('a site patrimonial (PSMV)', () => {
  it('is unread everywhere but in the Marais, the only one compared with its document', () => {
    expect(isUnreadPsmv(dossier('44109 EO 0071', 'US', 'PSMV'))).toBe(true);
    expect(isUnreadPsmv(dossier('75107 AB 0001', 'US', 'PSMV', '75056'))).toBe(true);
    expect(isUnreadPsmv(dossier('33063 AB 0001', 'US', 'PSMV', '33063'))).toBe(true);
    expect(isUnreadPsmv(dossier('75104 AB 0001', 'US', 'PSMV', '75056'))).toBe(false);
    expect(isUnreadPsmv(dossier('44109 MP 0108', 'US', 'PLUi'))).toBe(false);
  });
  it('is said at once: no download, no reading, whether or not the text has a chapter of that name', async () => {
    for (const run of ['fetchFromGpu', 'fetchFromUrl'] as const) {
      for (const zone of ['US', 'UB']) {
        const d = dossier('44109 EO 0071', 'US', 'PSMV');
        const never = async () => { throw new Error('downloaded'); };
        const { reader, log, said } = app(d, { cachedText: async () => text(zone, 12), fromGpu: never, fromUrl: never });
        await reader[run]();
        expect(said).toEqual([PSMV_MESSAGE]);
        expect(log).toEqual([]);
        expect(height(d)).toBeUndefined();
      }
    }
  });
  it('a pasted text is not read either', () => {
    const d = dossier('44109 EO 0071', 'US', 'PSMV');
    const { reader, said, log } = app(d);
    expect(reader.read(text('US', 12))).toBe(true);
    expect(said).toEqual([PSMV_MESSAGE]);
    expect(log).toEqual([]);
  });
});
