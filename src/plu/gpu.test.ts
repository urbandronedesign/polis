import { afterEach, describe, expect, it, vi } from 'vitest';

const pdfText = vi.hoisted(() => ({ value: '' }));
vi.mock('./documents', () => ({ pdfToText: async () => pdfText.value }));
import { reglementFromGpu } from './gpu';

const ID = '9d95558f9d36813b6c6b0de03b177264';

describe('reglementFromGpu', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('passes the zone file along, fragment included and encoded', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('%PDF-1.7'));
    vi.stubGlobal('fetch', fetchMock);
    pdfText.value = 'Article UB 1 '.repeat(400);
    const r = await reglementFromGpu(ID, { partition: 'DU_64102', nomfic: '64102_reglement_20250927.pdf#UB' });
    expect(r.text).toBeTruthy();
    expect(fetchMock.mock.calls[0][0]).toBe(
      `/api/gpu-reglement?gpuDocId=${ID}&partition=DU_64102&nomfic=64102_reglement_20250927.pdf%23UB`,
    );
  });

  it('refuses a one-page pointer note as the règlement (Grand Annecy)', async () => {
    vi.stubGlobal('fetch', async () => new Response('%PDF-1.7'));
    pdfText.value =
      'Dossier de PLUi-HMB  L’ensemble   des   pièces   du   PLUi-HMB   approuvé   le   18   Décembre   2025 est consultable ici : PLUi-HMB du Grand Annecy';
    const r = await reglementFromGpu(ID);
    expect(r.text).toBeNull();
    expect(r.note).toContain('note de renvoi');
  });
});
