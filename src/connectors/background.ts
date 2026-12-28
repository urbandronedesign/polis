/** What a connector lays on the map: the address of its images, their credit, and how their requests are signed and counted. */

import { connectors } from './client';
import type { Shown } from './model';
import { providerById, type Credit, type Provider, type Style } from './providers';
import { countImage } from './usage';

export interface Background {
  /** `<connector>/<style>`, kept as the person's choice. */
  id: string;
  name: string;
  of: string;
  tiles: string;
  size: 256 | 512;
  maxzoom: number;
  photo: boolean;
  credit: Credit[];
  logo?: Provider['logo'];
  provider?: Provider;
}

const STYLES = (id: string) => `polis.connecteur.${id}.cartes`;
/** Maps the person drew on the provider's site: names only, no key. */
export function ownStyles(p: Provider): Style[] {
  if (!p.own) return [];
  try {
    return (JSON.parse(localStorage.getItem(STYLES(p.id)) ?? '[]') as unknown[]).flatMap((id) => (typeof id === 'string' && p.own!.read(id) === id ? [{ id, name: id, tiles: p.own!.tiles(id) }] : []));
  } catch { return []; }
}
export const keepStyles = (p: Provider, ids: string[]): void => localStorage.setItem(STYLES(p.id), JSON.stringify([...new Set(ids)].slice(0, 20)));

export function backgroundsOf(list: Shown[], at = location.origin): Background[] {
  return list.flatMap((c): Background[] => {
    if (c.kind !== 'service') {
      if (c.kind === 'wms' && !c.layers) return [];
      return [{ id: c.id, name: c.name, of: 'Votre serveur', tiles: `${at}/api/connectors/${c.id}/tile/{z}/{x}/{y}`, size: c.kind === 'wms' ? 512 : 256, maxzoom: 22, photo: false, credit: [[c.credit || c.name, '']] }];
    }
    const p = providerById(c.id);
    if (!p) return [];
    return [...p.styles, ...ownStyles(p)].map((s) => ({ id: `${p.id}/${s.id}`, name: s.name, of: p.name, tiles: s.tiles, size: p.size, maxzoom: p.maxzoom, photo: !!s.photo, credit: [...p.credit, ...(s.credit ?? [])], logo: p.logo, provider: p }));
  });
}

/** Nothing: MapLibre asks for an empty image, and no provider is asked. */
export const NOTHING = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/** The addresses in the map's style carry `{key}`; the key itself goes in here, as each request leaves. */
export async function signer(b: Background, full: () => void): Promise<(url: string) => string> {
  if (!b.provider) return (url) => url;
  const p = b.provider;
  const key = encodeURIComponent(await connectors.key(p.id));
  let said = false;
  // The key is for this provider's addresses only, whatever other map is drawn.
  const start = b.tiles.slice(0, b.tiles.indexOf('{'));
  return (url) => {
    if (!url.startsWith(start) || !/\{key\}|%7Bkey%7D/i.test(url)) return url;
    if (countImage(p)) return url.replace(/\{key\}|%7Bkey%7D/i, key);
    if (!said) { said = true; queueMicrotask(full); }
    return NOTHING;
  };
}

/** One image, asked at once: what is wrong with the key or the address, in words. Null when it works. */
export async function trial(b: Background, z = 12, x = 2074, y = 1409): Promise<string | null> {
  let full = false;
  const sign = await signer(b, () => {});
  const url = sign(b.tiles.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  if (url === NOTHING) full = true;
  if (full) return 'La limite du mois est atteinte.';
  let r: Response;
  try { r = await fetch(url, { signal: AbortSignal.timeout(20_000), referrerPolicy: 'strict-origin-when-cross-origin' }); } catch {
    return `${b.of} ne répond pas à Polis : la clé est refusée, ou la connexion est coupée.`;
  }
  if (r.ok && /^image\//.test(r.headers.get('content-type') ?? '')) return null;
  if (!b.provider) return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Ce serveur répond par une erreur (${r.status}).`;
  if (r.status === 401 || r.status === 403) return `${b.of} refuse cette clé. Vérifiez-la, et les adresses qu’elle autorise (Polis est à l’adresse ${location.origin}).`;
  if (r.status === 404) return `${b.of} ne connaît pas cette carte.`;
  if (r.status === 429) return `${b.of} demande d’attendre : trop de demandes.`;
  return `${b.of} répond par une erreur (${r.status}).`;
}

/** Layers of a WMS service: those with a name can be asked for. */
export function wmsLayers(xml: string): { name: string; title: string }[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) return [];
  return [...doc.getElementsByTagNameNS('*', 'Layer')].flatMap((l) => {
    const own = (tag: string) => [...l.children].find((c) => c.localName === tag)?.textContent?.trim() ?? '';
    const name = own('Name');
    return name ? [{ name, title: own('Title') || name }] : [];
  });
}
