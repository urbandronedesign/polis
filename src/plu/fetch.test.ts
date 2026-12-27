import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchParcelDossier } from './fetch';
import { NOT_VERIFIED } from '../data/cities';
import bayonne from './__fixtures__/bayonne-cy-329.json';

/**
 * Live API Carto responses (26 Dec 2026). Geometries of the Bayonne fixture are
 * clipped around the parcel; the others are reduced to a square parcel.
 */

type Reply = unknown[] | number; // features, or an HTTP error status

const SQUARE = (x: number, y: number, dx = 0.0005, dy = 0.0005) => ({
  type: 'Polygon',
  coordinates: [[[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]]],
});
const feature = (properties: object, geometry: object = SQUARE(4.87, 45.748)) => ({
  type: 'Feature',
  geometry,
  properties,
});

let parcelNo = 0;
/** A distinct parcel per test, so the fetch-through cache never links two tests. */
function parcel(props: object = {}, geometry?: object) {
  const idu = `69383000BH${String(++parcelNo).padStart(4, '0')}`;
  return feature(
    { numero: '0034', section: 'BH', code_dep: '69', nom_com: 'Lyon', code_com: '123', com_abs: '000', code_arr: '383', contenance: 4927, code_insee: '69123', ...props, idu },
    geometry,
  );
}
const lyonZone = {
  gpu_doc_id: '6ce7ff87537d5cc5f2c7fc2ff3742c2e', gpu_status: 'production', partition: 'DU_200046977',
  libelle: 'URm1', typezone: 'U', nomfic: '200046977_reglement_20261109.pdf', urlfic: '',
  datappro: null, datvalid: '20261109', idurba: '200046977_PLUI_20261109',
};
const lyonDoc = { gpu_doc_id: lyonZone.gpu_doc_id, du_type: 'PLUi', grid_title: 'PLUI GRAND LYON LA METROPOLE' };

let lon = 4.8702;
/** Serve these layers (by the last path segment); any other layer is empty. */
function serve(layers: Record<string, Reply>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const layer = url.split('?')[0].split('/').pop()!;
    calls.push(layer);
    const reply = layers[layer] ?? [];
    return typeof reply === 'number'
      ? new Response('<html>Service indisponible</html>', { status: reply })
      : Response.json({ type: 'FeatureCollection', features: reply });
  });
  lon += 0.000001; // new cache key, still inside the square parcel
  return { calls, lookup: (x = lon, y = 45.7482) => fetchParcelDossier(x, y) };
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchParcelDossier', () => {
  it('surfaces every zone of a straddling parcel, the clicked one first (Bayonne)', async () => {
    const { lookup } = serve({
      parcelle: [bayonne.parcelle],
      'zone-urba': bayonne.zones,
      'prescription-surf': bayonne.prescriptions,
      document: [feature(bayonne.document)],
    });
    const d = (await lookup(-1.47, 43.485))!;
    expect(d.zones!.map((z) => [z.zoneCode, Math.round(z.share * 100)])).toEqual([['UB', 95], ['UYcg', 4], ['N', 1]]);
    expect(d.tierA.zoneCode).toBe('UB');
    expect(d.tierA.documentType).toBe('PLU');
    expect(d.warnings!.join()).toContain('à cheval sur 3 zones');
    expect(d.tierA.prescriptions).toContain('Secteur diversite sociale (Secteur 1) — 95 % de la parcelle');
    expect(d.tierA.citation.url).toBe(
      'https://data.geopf.fr/annexes/gpu/documents/DU_64102/e5bdd76ef742f32cf7e8df73f161b034/64102_reglement_20250927.pdf#UB',
    );
  });

  it('reads the document type from the GPU and leaves an absent approval date out (Lyon)', async () => {
    const { lookup } = serve({ parcelle: [parcel()], 'zone-urba': [feature(lyonZone)], document: [feature(lyonDoc)] });
    const d = (await lookup())!;
    expect(d.tierA.documentType).toBe('PLUi');
    expect(d.tierA.approvalDate).toBeUndefined();
    expect(d.parcel.id).toBe('69383 BH 0034');
    expect(d.warnings).toEqual([NOT_VERIFIED]);
    expect(d.reglementFile).toEqual({ partition: 'DU_200046977', nomfic: '200046977_reglement_20261109.pdf' });
  });

  it('falls back to idurba for the type, and never invents one', async () => {
    const byIdurba = serve({ parcelle: [parcel()], 'zone-urba': [feature(lyonZone)], document: 503 });
    expect((await byIdurba.lookup())!.tierA.documentType).toBe('PLUi');
    const unknown = serve({ parcelle: [parcel()], 'zone-urba': [feature({ ...lyonZone, idurba: '' })] });
    expect((await unknown.lookup())!.tierA.documentType).toBe('type de document non déterminé');
  });

  it('takes the largest zone of the parcel, not the street, for a point off-parcel', async () => {
    const { lookup } = serve({
      parcelle: [],
      'zone-urba': [feature({ ...lyonZone, libelle: 'UEi2' }, SQUARE(4.869, 45.748, 0.00115)), feature(lyonZone, SQUARE(4.87015, 45.748))],
    });
    const p = parcel();
    const inner = globalThis.fetch;
    // The exact point hits nothing; the 25 m box finds the parcel.
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url.includes('Polygon') ? Promise.resolve(Response.json({ features: [p] })) : inner(url, init));
    const d = (await lookup(4.8699, 45.7482))!;
    expect(d.tierA.zoneCode).toBe('URm1');
    expect(d.warnings!.join()).toContain('hors parcelle');
  });

  it('ignores a zone that only touches the parcel limit', async () => {
    const { lookup } = serve({
      parcelle: [parcel()],
      'zone-urba': [feature({ ...lyonZone, libelle: 'N' }, SQUARE(4.869, 45.748, 0.001 + 1e-7)), feature(lyonZone)],
    });
    const d = (await lookup())!;
    expect(d.zones!.map((z) => [z.zoneCode, z.limitOnly])).toEqual([['URm1', false], ['N', true]]);
    expect(d.warnings).toEqual([NOT_VERIFIED]);
  });

  it('finds carte communale sectors in their own layer (Louvières)', async () => {
    const { lookup } = serve({
      parcelle: [parcel()],
      'secteur-cc': [feature({ gpu_doc_id: 'e4be36bf859c6197df28336f9112a4d8', partition: 'DU_52295', libelle: 'ZC', libelong: null, typesect: '01', nomfic: '52295_rapport_20080307.pdf', urlfic: '52295_rapport_20080307.pdf', idurba: '52295_CC_20080307' })],
    });
    const d = (await lookup())!;
    expect(d.tierA).toMatchObject({ documentType: 'CC', zoneCode: 'ZC', isRnu: false });
    expect(d.reglementFile).toBeUndefined();
  });

  it('tells RNU, unread RNU status and unread layers apart', async () => {
    const rnu = serve({ parcelle: [parcel({ code_insee: '52488' })], municipality: [feature({ insee: '52488', name: 'THIVET', is_rnu: true })] });
    expect((await rnu.lookup())!.tierA).toMatchObject({ documentType: 'RNU', isRnu: true, prescriptions: [] });

    const down = serve({ parcelle: [parcel({ code_insee: '52489' })], municipality: 503, 'prescription-lin': 503 });
    const d = (await down.lookup())!;
    expect(d.tierA.isRnu).toBe(false);
    expect(d.tierA.citation.quote).toContain('non vérifié');
    expect(d.tierA.prescriptions).toEqual(['⚠ non vérifiées : linéaires (API Carto indisponible)']);
  });

  it('throws rather than reporting "no zone" when the zoning cannot be read, and does not cache it', async () => {
    const p = parcel();
    const at = 4.8703;
    await expect(serve({ parcelle: [p], 'zone-urba': 503 }).lookup(at)).rejects.toThrow('503');
    const d = await serve({ parcelle: [p], 'zone-urba': [feature(lyonZone)] }).lookup(at);
    expect(d!.tierA.zoneCode).toBe('URm1');
  });

  it('labels prescriptions with their value and servitudes with their category', async () => {
    const { lookup } = serve({
      parcelle: [parcel()],
      'zone-urba': [feature(lyonZone)],
      'prescription-surf': [feature({ libelle: 'Hauteur', txt: 'Secteur C4', typepsc: '39' }), feature({ libelle: 'Hauteur Max-13', txt: '13' })],
      'prescription-lin': [{ ...feature({ libelle: 'hauteur par niveaux, hors tout', txt: 'R+1+C' }), geometry: { type: 'MultiLineString', coordinates: [] } }],
      'assiette-sup-s': [feature({ suptype: 'pm1', nomsuplitt: '', typeass: 'Enveloppe des zonages réglementaires' })],
    });
    const { tierA } = (await lookup())!;
    expect(tierA.prescriptions).toEqual(['Hauteur (Secteur C4)', 'Hauteur Max-13', 'hauteur par niveaux, hors tout (R+1+C)']);
    expect(tierA.servitudes).toEqual(['PM1 · Enveloppe des zonages réglementaires']);
  });

  it('says "Lecture non vérifiée" for the Marais, not for a PSMV that is not read, and names a PSMV in full', async () => {
    const psmv = { ...lyonZone, libelle: 'US', partition: 'PSMV_75056', idurba: '75056_PSMV_20131218', nomfic: 'r.pdf' };
    const open = async (id: object, zone = psmv) => (await serve({ parcelle: [parcel(id)], 'zone-urba': [feature(zone)], document: [feature({ gpu_doc_id: zone.gpu_doc_id, du_type: 'PSMV' })] }).lookup())!;
    const marais = await open({ code_dep: '75', nom_com: 'Paris', code_com: '056', code_arr: '104', code_insee: '75056' });
    expect(marais.parcel.id).toMatch(/^75104/);
    expect(marais.warnings![0]).toBe(NOT_VERIFIED);
    expect(marais.warnings!.join()).toContain('Site patrimonial couvert par un plan de sauvegarde et de mise en valeur (PSMV)');
    const other = await open({});
    expect(other.tierA.documentType).toBe('PSMV');
    expect(other.warnings).not.toContain(NOT_VERIFIED);
  });
});
