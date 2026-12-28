/** Walk to the nearest public parks. Streets, places and distances come from access/. A failure is never « no park ». */

import { cityOf } from '../../data/cities';
import { signedArea, type Frame, type Pt } from '../../volume/frame';
import { loadOsm, loadWays } from '../access/load';
import { createNet, type Net } from '../access/network';
import { walkTo, type Reached } from '../access/places';
import { routeTo } from './route';

export interface Park extends Reached { /** m², from the outline kept in the extract. */ area: number }
export type Parks = { state: 'ok'; net: Net; day: string; /** Nearest first. */ list: Park[]; /** Way to the first one, along the streets. */ route: Pt[]; at: Date }
  | { state: 'uncovered' };

/** `wanted`: false when nobody waits for the answer any more. */
export async function loadParks(frame: Frame, parcel: Pt[], codeInsee: string, wanted: () => boolean): Promise<Parks> {
  const osm = await loadOsm(codeInsee, cityOf(codeInsee)?.communes ?? [], frame);
  if (!osm) return { state: 'uncovered' };
  const net = createNet(await loadWays(frame), parcel);
  if (!net) throw new Error('aucune rue de l’IGN à moins de 80 m de la parcelle');
  const list: Park[] = [];
  let since = performance.now();
  for (const p of osm.places) {
    if (p.family !== 'parcs') continue;
    const r = walkTo(net, p);
    if (r) list.push({ ...r, area: p.ring ? Math.abs(signedArea(p.ring)) : 0 });
    if (performance.now() - since > 14) {
      await new Promise((f) => setTimeout(f));
      if (!wanted()) throw new Error('arrêté');
      since = performance.now();
    }
  }
  list.sort((a, b) => a.m - b.m);
  const x = list[0] && net.snap(list[0].at, 1);
  return { state: 'ok', net, day: osm.day, list, route: x ? routeTo(net, x) : [], at: new Date() };
}
