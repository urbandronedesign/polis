/** One answer for the main map and the 3D view: the same layer, asked twice for the same place, is fetched once. */

import type { Box } from '../context/geo';
import type { Loaded, MapLayer, Place } from './model';

let of = '';
const kept = new Map<string, Promise<Loaded>>();

/** Layers fed by the site data are never kept: those data arrive in several steps. A failure is forgotten at once. */
export function loadShared(l: MapLayer, place: Place, view: Box): Promise<Loaded> {
  if (l.usesSite) return l.load(place, view);
  // Another parcel: the answers of the last one are let go.
  const here = `${place.dossier.parcel.id} ${place.frame.lon0},${place.frame.lat0}`;
  if (here !== of) { kept.clear(); of = here; }
  const key = `${l.id} ${[view.x0, view.y0, view.x1, view.y1].join()}`;
  const known = kept.get(key);
  if (known) return known;
  const got = l.load(place, view);
  kept.set(key, got);
  const forget = () => { if (kept.get(key) === got) kept.delete(key); };
  // Part of it did not come: « Réessayer » must ask again.
  got.then((x) => { if (x.drawing.lost) forget(); }, forget);
  return got;
}
