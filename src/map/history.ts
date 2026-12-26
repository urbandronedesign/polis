/**
 * Historical maps and aerial photos from the IGN Géoplateforme (keyless WMTS).
 * Only layers checked to hold an image in Paris and/or other French cities are listed.
 */

export interface Period {
  id: string;
  label: string;
  layer: string;
  style: string;
  format: 'png' | 'jpeg';
  /** Deepest zoom served; beyond it the image is only enlarged. */
  maxzoom: number;
  kind: 'carte' | 'photo';
  note: string;
}

const PHOTO = 'Photos assemblées sur plusieurs années : la date exacte ici n’est pas indiquée.';
const MAP = 'Carte à petite échelle : lisez le quartier, ne mesurez pas la parcelle.';

export const PERIODS: Period[] = [
  { id: 'cassini', label: 'XVIIIe siècle · Cassini', layer: 'BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI', style: 'normal', format: 'png', maxzoom: 14, kind: 'carte', note: `${MAP} Le calage sur la carte actuelle est approximatif.` },
  { id: 'etatmajor', label: '1820-1866 · État-major', layer: 'GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', style: 'normal', format: 'jpeg', maxzoom: 15, kind: 'carte', note: `${MAP} Le calage sur la carte actuelle est approximatif.` },
  { id: 'p1949', label: '1949 · Photo (Paris)', layer: 'ORTHOIMAGERY.EDUGEO.PARIS1949', style: 'normal', format: 'png', maxzoom: 18, kind: 'photo', note: 'Photo aérienne de 1949, Paris et ses abords seulement.' },
  { id: 'c1950', label: '1950 · Carte', layer: 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', style: 'SCAN50_1950', format: 'jpeg', maxzoom: 15, kind: 'carte', note: MAP },
  { id: 'p1950', label: '1950-1965 · Photo', layer: 'ORTHOIMAGERY.ORTHOPHOTOS.1950-1965', style: 'BDORTHOHISTORIQUE', format: 'png', maxzoom: 18, kind: 'photo', note: PHOTO },
  { id: 'p1965', label: '1965-1980 · Photo', layer: 'ORTHOIMAGERY.ORTHOPHOTOS.1965-1980', style: 'BDORTHOHISTORIQUE', format: 'png', maxzoom: 18, kind: 'photo', note: PHOTO },
  { id: 'p1980', label: '1980-1995 · Photo', layer: 'ORTHOIMAGERY.ORTHOPHOTOS.1980-1995', style: 'BDORTHOHISTORIQUE', format: 'png', maxzoom: 18, kind: 'photo', note: PHOTO },
  { id: 'p2000', label: '2000-2005 · Photo', layer: 'ORTHOIMAGERY.ORTHOPHOTOS2000-2005', style: 'normal', format: 'jpeg', maxzoom: 18, kind: 'photo', note: PHOTO },
  { id: 'p2006', label: '2006-2010 · Photo', layer: 'ORTHOIMAGERY.ORTHOPHOTOS2006-2010', style: 'normal', format: 'jpeg', maxzoom: 18, kind: 'photo', note: PHOTO },
];

/** Tile URL template; {z}/{x}/{y} are filled by MapLibre. */
export function periodTiles(p: Period): string {
  return (
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
    `&LAYER=${p.layer}&STYLE=${p.style}&TILEMATRIXSET=PM&FORMAT=image/${p.format}` +
    '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'
  );
}

export function tileAt(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const a = (lat * Math.PI) / 180;
  return {
    x: Math.floor(((lon + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan(a) + 1 / Math.cos(a)) / Math.PI) / 2) * n),
  };
}

export type Coverage = 'yes' | 'none' | 'unavailable';

/** Is there an image at this point? 404 = none there; anything else wrong = service unavailable. */
export async function coverageAt(p: Period, lon: number, lat: number, zoom: number): Promise<Coverage> {
  // MapLibre asks 256 px tiles one level deeper than its own zoom.
  const z = Math.max(6, Math.min(p.maxzoom, Math.round(zoom + 1)));
  const { x, y } = tileAt(lon, lat, z);
  try {
    const res = await fetch(periodTiles(p).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
    return res.ok ? 'yes' : res.status === 404 ? 'none' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
