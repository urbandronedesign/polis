/** Walking time along streets, from IGN's isochrone service, and what each band of time gives access to. */

import type { Geometry } from '../../../data/apicarto';
import { polygons, signedArea, type Frame, type Pt } from '../../../volume/frame';
import type { Poly } from '../../geo';
import { json } from './http';
import type { Network, Stop } from './network';

export const MINUTES = [5, 10, 15] as const;
/** The service's own walking speed, checked on 2026-12-27: its 15 min and its 1 000 m give the same outline.
 *  Distances are what we ask for, so the speed printed on the sheet stays true if the service changes its own. */
const METRES_PER_MINUTE = 4000 / 60;
export const metres = (minutes: number): number => Math.round(minutes * METRES_PER_MINUTE);

/** Even-odd test, courtyards included. */
export const holds = (area: Poly[], [x, y]: Pt): boolean => area.some((p) => {
  let odd = false;
  for (const r of [p.ring, ...p.holes]) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[i];
      const [bx, by] = r[j];
      if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) odd = !odd;
    }
  }
  return odd;
});

const size = (area: Poly[]): number => area.reduce((s, p) => s + Math.abs(signedArea(p.ring)) - p.holes.reduce((h, r) => h + Math.abs(signedArea(r)), 0), 0);

export function readIsochrone(j: unknown, frame: Frame, minutes: number): Poly[] {
  const a = j as { geometry?: Geometry; costValue?: unknown; costType?: unknown; profile?: unknown } | null;
  const area = a?.geometry && Array.isArray(a.geometry.coordinates) ? polygons(a.geometry, frame) : [];
  if (!area.length || a?.profile !== 'pedestrian' || a.costType !== 'distance' || Number(a.costValue) !== metres(minutes)) throw new Error('IGN, temps à pied : réponse inattendue');
  // Far from any street the service answers with a tiny shape around the point, and no error.
  if (size(area) < 0.05 * Math.PI * metres(minutes) ** 2) throw new Error('IGN, temps à pied : aucune rue trouvée près de ce point');
  return area;
}

export async function loadWalk(frame: Frame, lon: number, lat: number): Promise<Poly[][]> {
  const all = await Promise.all(MINUTES.map(async (m) => readIsochrone(await json('IGN, temps à pied', `https://data.geopf.fr/navigation/isochrone?${new URLSearchParams({
    resource: 'bdtopo-valhalla', point: `${lon.toFixed(6)},${lat.toFixed(6)}`, costType: 'distance', costValue: String(metres(m)), distanceUnit: 'meter',
    profile: 'pedestrian', direction: 'departure', geometryFormat: 'geojson', crs: 'EPSG:4326',
  })}`), frame, m)));
  if (all.some((a, i) => i > 0 && size(a) <= size(all[i - 1]))) throw new Error('IGN, temps à pied : contours incohérents');
  return all;
}

/** Index of the first band where one entrance of the stop lies, -1 beyond the last. */
export const bandOf = (bands: Poly[][], doors: Pt[]): number => bands.findIndex((a) => doors.some((p) => holds(a, p)));

export interface Reached { stops: Stop[]; lines: string[] }
/** Stops of each band, and the lines met there for the first time. */
export function reached(net: Network, bands: Poly[][]): Reached[] {
  const seen = new Set<string>();
  const of = net.stops.map((s) => bandOf(bands, s.doors));
  return bands.map((_, i) => {
    const stops = net.stops.filter((_s, k) => of[k] === i);
    const lines = [...new Set(stops.flatMap((s) => s.lines))].filter((l) => !seen.has(l));
    lines.forEach((l) => seen.add(l));
    return { stops, lines };
  });
}
