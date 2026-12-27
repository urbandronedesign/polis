import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blankRuleSet } from './catalog';
import type { ParcelDossier } from './fetch';
import { PAGE_BREAK } from './pdfText';
import { isUnreadPsmv, PSMV_MESSAGE } from './psmv';
import { FETCH_FIRST, reglementReader, type Desk } from './reglement';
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
    current: () => open, cachedText: async () => undefined,
    saveText: (id) => log.push(`text ${id}`),
    fromGpu: async () => ({ text: text('UA', 12) }),
    say: (m) => said.push(m), changed: () => log.push('rules'), ...over,
  };
  return { reader: reglementReader(desk), log, said, switchTo: (d: ParcelDossier | null) => { open = d; log.length = 0; } };
}
const height = (d: ParcelDossier) => d.rules.find((r) => r.key === 'hauteur_max_m')?.readings?.map((r) => r.value);

describe('another parcel is opened during a download', () => {
  for (const [name, wait] of [['the GPU answers late', 'fromGpu'], ['the kept text comes late', 'cachedText']] as const) {
    for (const answer of ['text', 'nothing'] as const) {
      it(`${name}, with ${answer}: nothing saved, nothing shown, neither parcel changed`, async () => {
        const a = dossier('A', 'UA');
        const b = dossier('B', 'UA'); // same zone name in another town: the text would be read without a complaint
        let release!: () => void;
        const late = new Promise<void>((r) => { release = r; });
        const t = answer === 'text' ? text('UA', 12) : null;
        const { reader, log, said, switchTo } = app(a, { [wait]: async () => { await late; return wait === 'cachedText' ? t ?? undefined : { text: t }; } });
        const running = reader.fetchFromGpu();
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

describe('one way in: the zone’s chapter in the file of the GPU', () => {
  const both = `${text('UA', 12)}\f${text('UE', 18)}`;
  it('no path reads words that are pasted, or another address', () => {
    expect(Object.keys(app(dossier('A', 'UA')).reader).sort()).toEqual(['fetchFromGpu', 'find']);
    const src = new URL('../', import.meta.url);
    for (const f of (readdirSync(src, { recursive: true }) as string[]).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) {
      expect(readFileSync(new URL(f.replace(/\\/g, '/'), src), 'utf8'), f).not.toMatch(/\/api\/fetch|pluDocBase/);
    }
  });
  it('pasted words are only looked for: page and zone are said, and no rule changes', async () => {
    const d = dossier('A', 'UA');
    const { reader, log } = app(d, { cachedText: async () => both });
    const ask = (m: number) => reader.find(`La hauteur maximale des  constructions\nest fixée à ${m} mètres au faîtage.`);
    expect(await ask(12)).toMatchObject({ page: 2, message: expect.stringContaining('dans le chapitre de votre zone UA') });
    expect(await ask(18)).toMatchObject({ page: 4, message: expect.stringContaining('Ce passage est dans le chapitre d’une autre zone : UE.') });
    expect(await ask(45)).toContain('n’est pas dans le règlement');
    expect({ log, rules: d.rules }).toEqual({ log: [], rules: blankRuleSet() });
  });
  it('without the official text nothing is looked for', async () => {
    expect(await app(dossier('A', 'UA')).reader.find('La hauteur maximale des constructions')).toBe(FETCH_FIRST);
  });
  it('a chapter that is not found gives no rule', async () => {
    const d = dossier('A', 'UZ');
    const { reader, said } = app(d);
    await reader.fetchFromGpu();
    expect(said[0]).toContain('introuvable');
    expect(height(d)).toBeUndefined();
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
    for (const zone of ['US', 'UB']) {
        const d = dossier('44109 EO 0071', 'US', 'PSMV');
        const never = async () => { throw new Error('downloaded'); };
        const { reader, log, said } = app(d, { cachedText: async () => text(zone, 12), fromGpu: never });
        await reader.fetchFromGpu();
        expect(said).toEqual([PSMV_MESSAGE]);
        expect(log).toEqual([]);
        expect(height(d)).toBeUndefined();
    }
  });
});
