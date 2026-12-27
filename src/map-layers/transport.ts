/** Stops on the live map: names and line badges move with the zoom, so they are not taken from the paper sheets. */

import { MODES, noun, type Mode, type Network, type Stop } from '../context/themes/transports/network';
import { HUE } from '../context/themes/transports/draw';
import { passages, type Service } from '../context/themes/transports/service';
import type { StopKind } from '../data/transport';
import { STOPS_MISSING } from '../site/wording';
import type { Pt } from '../volume/frame';
import { blankDrawing, Waiting, type Drawing, type MapLayer, type Mark } from './model';
import { stopKey } from './links';
import { modePicture, modeShift, shortened, stopPicture, textPicture } from './pictures';

const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rankOf = (m: Mode, at: Pt) => MODES.indexOf(m) * 10_000 + far(at, [0, 0]);

const names = (net: Network, s: Stop, under?: string, shift = modeShift(s.mode)): Mark =>
  ({ at: s.at, svg: stopPicture(net, s, under), anchor: 'left', shift: [shift, 0], rank: rankOf(s.mode, s.at) });

export function withStops(d: Drawing, data: unknown): void {
  const net = data as Network;
  for (const s of [...net.stops].sort((a, b) => MODES.indexOf(b.mode) - MODES.indexOf(a.mode))) {
    for (const at of s.mode === 'bus' ? s.points : [s.at]) d.marks.push({ at, svg: modePicture(s.mode), always: true, rank: rankOf(s.mode, at) });
    d.marks.push(names(net, s));
  }
}

export function withPassages(d: Drawing, data: unknown): void {
  const { net, service } = data as { net: Network; service: Service };
  for (const s of net.stops) {
    const n = passages(s, service.day);
    d.marks.push(names(net, s, n === null ? 'non renseigné' : `${n > 0 && n < 1 ? '< 1' : Math.round(n).toLocaleString('fr-FR')} passages par jour`, 11));
  }
}

const MODE_OF: Record<StopKind, Mode> = { subway: 'metro', rail: 'fer', tram: 'tram', bus: 'bus', stop: 'autre' };
/** The stops listed in the right panel, on their exact places. */
export const nearStops: MapLayer = {
  id: 'arrets-proches', group: 'Transports', title: 'Arrêts proches', source: '© contributeurs OpenStreetMap, ODbL.', slot: 'arrets', form: 'point', reach: 600, on: true, usesSite: true,
  missing: STOPS_MISSING,
  async load({ frame, site }) {
    if (!site) throw new Waiting();
    if (!site.transport) throw new Error('OpenStreetMap ne répond pas');
    const stops = site.transport.map((s) => ({ s, at: frame.toLocal([s.lon, s.lat]), mode: MODE_OF[s.kind], key: stopKey(s) }));
    const d = blankDrawing();
    d.legend = 'À vol d’oiseau, 500 m au plus';
    for (const { s, at, mode, key } of [...stops].reverse()) {
      d.marks.push({ at, svg: modePicture(mode), always: true, rank: rankOf(mode, at), key });
      d.marks.push({ at, svg: textPicture(shortened(s.name, 34), { size: mode === 'bus' ? 11 : 13, bold: mode !== 'bus', under: `${s.distanceM} m` }), anchor: 'left', shift: [modeShift(mode), 0], rank: rankOf(mode, at), key });
    }
    d.rows = MODES.filter((m) => stops.some((x) => x.mode === m)).map((m) => ({
      c: { id: m, label: m === 'autre' ? 'Arrêt, mode non précisé' : noun(m, true), fill: HUE[m] }, value: String(stops.filter((x) => x.mode === m).length),
      swatch: (x, y, w, h) => `<g transform="translate(${x + w / 2} ${y + h / 2}) scale(.17) translate(-11 -11)">${modePicture(m).body}</g>`,
    }));
    d.notes = ['Les 12 noms les plus proches, une fois chacun. Pour les lignes et tous les arrêts : « Stations, arrêts et lignes ».', ...(stops.length ? [] : ['OpenStreetMap n’indique aucun arrêt à moins de 500 m.'])];
    return {
      drawing: d, at: new Date(),
      read(p, reach) {
        const hit = stops.map((x) => ({ x, m: far(x.at, p) })).filter(({ x, m }) => m <= reach * (x.mode === 'bus' ? 1 : 1.6)).sort((a, b) => a.m - b.m)[0]?.x;
        return hit ? { text: `${hit.mode === 'autre' ? 'Arrêt' : noun(hit.mode)} « ${hit.s.name} » · à ${hit.s.distanceM} m du centre de la parcelle, à vol d’oiseau`, key: hit.key } : null;
      },
    };
  },
};


