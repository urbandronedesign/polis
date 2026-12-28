import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backgroundsOf, keepStyles, NOTHING, signer } from './background';
import { checkOwn, square, tileAddress, type Own } from './model';
import { providerById, PROVIDERS } from './providers';
import { countImage, firstLimit, limitOf, setLimitOf, used } from './usage';

const mapbox = providerById('mapbox')!;
const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
beforeEach(() => { kept.clear(); vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ key: 'pk.a.b' }))); });

describe('the catalogue', () => {
  it('has whole addresses, a credit and secure links', () => {
    for (const p of PROVIDERS) {
      expect(p.credit.length, p.id).toBeGreaterThan(0);
      for (const s of p.styles) for (const mark of ['{z}', '{x}', '{y}', '{key}']) expect(s.tiles, `${p.id} ${s.id}`).toContain(mark);
      for (const u of [p.signup, p.pricing, ...p.styles.map((s) => s.tiles), ...p.credit.map((c) => c[1])]) expect(u).toMatch(/^https:\/\//);
    }
  });
  it('takes a public Mapbox token only', () => {
    expect(mapbox.check('pk.abc.def')).toBeNull();
    expect(mapbox.check('sk.abc.def')).toContain('secret');
    expect(mapbox.check('abcdefgh')).not.toBeNull();
  });
  it('reads the address of a map of Mapbox Studio', () => {
    expect(mapbox.own!.read('mapbox://styles/ecole/cl123')).toBe('ecole/cl123');
    expect(mapbox.own!.read('ecole/cl123?x=1')).toBeNull();
    keepStyles(mapbox, ['ecole/cl123', '../../x']);
    const all = backgroundsOf([{ id: 'mapbox', kind: 'service', hasKey: true }], 'http://p');
    expect(all.filter((b) => b.tiles.includes('ecole/cl123'))).toHaveLength(1);
    expect(all.some((b) => b.tiles.includes('..'))).toBe(false);
  });
});

describe('the limit of the month', () => {
  it('starts at half of what is free, and starts again each month', () => {
    expect(limitOf(mapbox)).toBe(100_000);
    expect(firstLimit(mapbox)).toBe(100_000);
    countImage(mapbox, new Date('2026-12-31T12:00'));
    expect(used('mapbox', new Date('2026-12-31T13:00'))).toBe(1);
    expect(used('mapbox', new Date('2027-01-01T13:00'))).toBe(0);
  });
  it('asks the provider for nothing past it, and says so once', async () => {
    setLimitOf(mapbox, 2);
    const full = vi.fn();
    const sign = await signer(backgroundsOf([{ id: 'mapbox', kind: 'service', hasKey: true }], 'http://p')[0], full);
    const url = 'https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/tiles/512/1/1/1?access_token={key}';
    expect([sign(url), sign(url), sign(url), sign(url)]).toEqual([url.replace('{key}', 'pk.a.b'), url.replace('{key}', 'pk.a.b'), NOTHING, NOTHING]);
    await Promise.resolve();
    expect(full).toHaveBeenCalledTimes(1);
  });
  it('leaves the other maps alone', async () => {
    const sign = await signer(backgroundsOf([{ id: 'mapbox', kind: 'service', hasKey: true }], 'http://p')[0], () => {});
    expect(sign('https://data.geopf.fr/wmts?x')).toBe('https://data.geopf.fr/wmts?x');
    expect(sign('https://autre.example/{key}/1')).toBe('https://autre.example/{key}/1');
    expect(used('mapbox')).toBe(0);
  });
});

describe('a server of the person', () => {
  const ok = { kind: 'xyz', url: 'https://carto.ecole.fr/{z}/{x}/{y}.png', auth: 'none' };
  it.each([
    [{ url: 'http://carto.ecole.fr/{z}/{x}/{y}.png' }, 'https'],
    [{ url: 'https://a:b@carto.ecole.fr/{z}/{x}/{y}.png' }, 'mot de passe'],
    [{ url: 'https://carto.ecole.fr/{z}/{x}/{y}.png?apikey=123' }, 'contient une clé'],
    [{ url: 'https://{s}.ecole.fr/{z}/{x}/{y}.png' }, 'non valide|en entier|repères'],
    [{ url: 'https://{x}.ecole.fr/{z}/{x}/{y}.png' }, 'en entier'],
    [{ url: 'https:/{z}.ecole.fr/{z}/{x}/{y}.png' }, 'en entier'],
    [{ url: 'https:\\\\{z}.ecole.fr/{z}/{x}/{y}.png' }, 'en entier'],
    [{ url: 'file:///c:/{z}/{x}/{y}' }, 'https'],
    [{ url: 'https://carto.ecole.fr/a.png' }, 'doit contenir'],
    [{ auth: 'header', field: 'Host', secret: 'x' }, 'en-tête'],
    [{ auth: 'query', field: 'a&b', secret: 'x' }, 'paramètre'],
    [{ auth: 'bearer', secret: 'a\nb' }, 'caractères'],
    [{ auth: 'bearer' }, 'clé'],
  ])('refuses %j', (more, why) => { expect(() => checkOwn({ ...ok, ...more })).toThrow(new RegExp(why)); });
  it('takes one of the local network without https', () => { expect(checkOwn({ ...ok, url: 'http://192.168.1.4/{z}/{x}/{y}.png' }).name).toBe('192.168.1.4'); });
  it('covers the world with one square, and cuts it in the right order', () => {
    expect(square(0, 0, 0).map(Math.round)).toEqual([-20037508, -20037508, 20037508, 20037508]);
    expect(square(1, 1, 0).map(Math.round)).toEqual([0, 0, 20037508, 20037508]);
    const old = tileAddress(checkOwn({ kind: 'wms', url: 'https://w.fr/ows', auth: 'none', layers: 'a', version: '1.1.1' }) as Own, 1, 1, 0);
    expect(old.searchParams.get('SRS')).toBe('EPSG:3857');
  });
});
