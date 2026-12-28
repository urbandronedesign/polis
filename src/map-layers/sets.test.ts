import { describe, expect, it } from 'vitest';
import { CATALOG, scaleText } from './catalog';
import { existsIn, layerById, LAYERS } from './registry';
import { VEIL } from './render';
import { askedBy, cleaned, QUESTIONS, readSaved, VEILS } from './sets';

const CITIES = ['75111', '93066', '78646', '44109', '15014'];

describe('questions', () => {
  it('turn on layers that exist there, one surface and one set of stops at most', () => {
    for (const q of QUESTIONS) for (const code of CITIES) {
      const ids = q.layers(code);
      const all = ids.map((id) => layerById(id));
      expect(all.every((l) => l && existsIn(l, code)), `${q.id} ${code}`).toBe(true);
      const slots = all.flatMap((l) => l!.slot ?? []);
      expect(new Set(slots).size, `${q.id} ${code}`).toBe(slots.length);
    }
  });
  it('are told apart by what they show, in any order', () => {
    for (const code of CITIES) for (const q of QUESTIONS) expect(askedBy([...q.layers(code)].reverse(), code)?.id).toBe(q.id);
    expect(askedBy(['arbres'], '75111')).toBeUndefined();
  });
  it('each say what they leave out', () => { for (const q of QUESTIONS) expect(q.limit.length).toBeGreaterThan(30); });
});

describe('what is remembered', () => {
  const store = (v: string | null) => ({ getItem: () => v });
  it('comes back in the same order', () => {
    expect(readSaved(LAYERS, store(JSON.stringify({ layers: ['arbres', 'plu-zones', 'bati-hauteurs'], veils: { 'bati-hauteurs': 1 } })))).toEqual({ layers: ['arbres', 'plu-zones', 'bati-hauteurs'], veils: { 'bati-hauteurs': 1 } });
  });
  it('keeps an empty choice: the reader removed everything', () => expect(readSaved(LAYERS, store('{"layers":[]}'))?.layers).toEqual([]));
  it('drops what is no longer true', () => {
    expect(cleaned({ layers: ['disparue', 'arbres', 'arbres', 'bruit-lden', 'bati-hauteurs', 3], veils: { arbres: 7, disparue: 1 } }, LAYERS)).toEqual({ layers: ['arbres', 'bruit-lden'], veils: {} });
  });
  it('brings back the sun, the wind and the slope from before they were two layers', () => expect(cleaned({ layers: ['soleil-vent-pente'] }, LAYERS)?.layers).toEqual(['soleil', 'vent-pente']));
  it('starts afresh from a damaged or missing value', () => { for (const v of [null, '{', '3', '{}']) expect(readSaved(LAYERS, store(v))).toBeNull(); });
  it('offers the usual strength', () => expect(VEILS.some((v) => v.value === VEIL)).toBe(true));
});

describe('catalogue', () => {
  it('has one entry for each layer, and none for a layer that is gone', () => expect(Object.keys(CATALOG).sort()).toEqual(LAYERS.map((l) => l.id).sort()));
  it('lets no sheet of population, clay or air go down to the plan of one parcel', () => {
    for (const [id, e] of Object.entries(CATALOG)) if (/^pop-|argiles|no2|nappe|densite/.test(id)) expect(e.drawn.plan, id).toBe('no');
    // In 3D too, what is drawn at 1:25 000 would lie about a street.
    for (const id of ['sol-argiles', 'inondation-nappe']) expect(CATALOG[id].drawn.volume, id).toBe('no');
  });
  it('agrees with the source on the licence, in both directions', () => {
    for (const l of LAYERS) {
      if (/ODbL/.test(l.source)) expect(CATALOG[l.id].licence, l.id).not.toBe('LO');
      expect(CATALOG[l.id].licence === 'à confirmer', l.id).toBe(/licence à confirmer/.test(l.source));
    }
  });
  it('calls no volunteer data official', () => {
    for (const l of LAYERS) if (/^©[^;]*OpenStreetMap/.test(l.source)) expect(CATALOG[l.id].family, l.id).toBe('contribue');
    for (const id of ['pop-densite', 'bruit-lden', 'no2']) expect(CATALOG[id].family).toBe('producteur');
  });
  it('keeps district data off the plan, and offers a section only what has a height', () => {
    for (const id of ['inondation-alea', 'sol-carrieres', 'sols-pollues', 'installations-classees', 'bruit-lden', 'bruit-ln']) expect(CATALOG[id].drawn.plan, id).toBe('no');
    for (const id of ['plu-filets', 'plu-hauteurs']) expect(CATALOG[id].drawn.coupe, id).toBe('could');
  });
  it('says at which scale each one is read, and whose opinion that is', () => {
    for (const id of Object.keys(CATALOG)) expect(CATALOG[id].minScale).toBeGreaterThanOrEqual(200);
    expect(scaleText('sol-argiles')).toMatch(/1:25.000/);
    expect(scaleText('sol-argiles')).toContain('Avis');
  });
});
