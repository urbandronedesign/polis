import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadRequest, download, getReglementPdf, parseReglementRequest } from './gpuArchive';

const gpuDocId = 'e5bdd76ef742f32cf7e8df73f161b034';
const partition = 'DU_64102';
const nomfic = '64102_reglement_20250927.pdf';
const parse = (q: Record<string, string>) => parseReglementRequest(new URLSearchParams(q));

describe('parseReglementRequest', () => {
  it('accepts an id alone, and strips the zone fragment of nomfic', () => {
    expect(parse({ gpuDocId })).toEqual({ gpuDocId });
    expect(parse({ gpuDocId, partition, nomfic: `${nomfic}#UB` })).toEqual({ gpuDocId, partition, nomfic });
  });

  it.each([
    { gpuDocId: '' },
    { gpuDocId: '../../x' },
    { gpuDocId, partition: '..', nomfic },
    { gpuDocId, partition, nomfic: '../../secret.pdf' },
    { gpuDocId, partition, nomfic: 'a\\b.pdf' },
    { gpuDocId, partition, nomfic: 'page.html' },
  ])('refuses %o', (q) => {
    expect(() => parse(q as Record<string, string>)).toThrow(BadRequest);
  });
});

describe('getReglementPdf', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the direct file without touching the GPU site', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('%PDF-1.6 …'));
    vi.stubGlobal('fetch', fetchMock);
    const r = await getReglementPdf({ gpuDocId, partition, nomfic });
    expect(r.filename).toBe(nomfic);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      `https://data.geopf.fr/annexes/gpu/documents/${partition}/${gpuDocId}/${nomfic}`,
    ]);
  });

  it('rejects an HTML page served as 200, then reports the archive outage too', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.startsWith('https://data.geopf.fr')
        ? new Response('<!DOCTYPE html><title>Page d’erreur</title>')
        : new Response('Service indisponible', { status: 503 }));
    await expect(getReglementPdf({ gpuDocId, partition, nomfic })).rejects.toThrow(/not a PDF.*maintenance/);
  });

  it('tries a cut-off download once more, but takes an HTTP refusal as an answer', async () => {
    let n = 0;
    vi.stubGlobal('fetch', async () => { if (!n++) throw new Error('terminated'); return new Response('%PDF-1.6 …'); });
    expect((await getReglementPdf({ gpuDocId, partition, nomfic })).filename).toBe(nomfic);
    expect(n).toBe(2);
    const refused = vi.fn(async (_url: string) => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', refused);
    await expect(getReglementPdf({ gpuDocId, partition, nomfic })).rejects.toThrow('404');
    expect(refused.mock.calls.filter((c) => c[0].includes('/annexes/'))).toHaveLength(1);
  });

  it('starts again beside a download that slows to a trickle, and stops the slow one', async () => {
    const stopped: number[] = [];
    let n = 0;
    vi.stubGlobal('fetch', async (_url: string, { signal }: RequestInit) => {
      const mine = n++;
      signal!.addEventListener('abort', () => stopped.push(mine));
      if (mine) return new Response('%PDF-1.6 whole');
      return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('%PDF-1.6 half')); signal!.addEventListener('abort', () => c.error(signal!.reason)); } }));
    });
    expect((await download('https://data.geopf.fr/x.pdf', 30)).toString()).toBe('%PDF-1.6 whole');
    expect([n, stopped.includes(0)]).toEqual([2, true]);
  });

  it('never stops the one ahead: a slow connection gets its file', async () => {
    let n = 0;
    vi.stubGlobal('fetch', async (_url: string, { signal }: RequestInit) => {
      const slow = !n++;
      return new Response(new ReadableStream({
        start(c) {
          signal!.addEventListener('abort', () => c.error(signal!.reason));
          if (slow) { c.enqueue(new TextEncoder().encode('%PDF-1.6 slow ')); setTimeout(() => { c.enqueue(new TextEncoder().encode('but whole')); c.close(); }, 150); }
        },
      }));
    });
    expect((await download('https://data.geopf.fr/x.pdf', 20)).toString()).toBe('%PDF-1.6 slow but whole');
  });

  it('refuses an archive redirect to another host', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/x.zip' } }));
    await expect(getReglementPdf({ gpuDocId })).rejects.toThrow('unexpected archive host');
  });
});
