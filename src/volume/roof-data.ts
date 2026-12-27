/** Roof shapes of the neighbours, from the heights already loaded for the sun map: no request of its own. */

import type { Roof, RoofKind } from './lod2';
import type { Survey } from './roofs';
import { N } from './roofs';
import type { RoofJob } from './roof.worker';
import { HALF, type Ground, type Neighbour } from './site3d';

/** One entry per building, null where nothing could be worked out. */
export function roofsFor(neighbours: Neighbour[], survey: Survey, ground: Ground | null, stop: AbortSignal): Promise<(Roof | null)[]> {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./roof.worker.ts', import.meta.url), { type: 'module' });
    const end = (): void => worker.terminate();
    stop.addEventListener('abort', () => { end(); fail(new Error('arrêté')); }, { once: true });
    worker.onmessage = ({ data }: MessageEvent<(Roof | null)[]>) => { end(); done(data); };
    worker.onerror = (e) => { end(); fail(new Error(e.message)); };
    const job: RoofJob = {
      list: neighbours.map(({ id, ring, holes, height, groundZ, roofCode }) => ({ id, ring, holes, height, groundZ, roofCode })),
      field: { z: survey.z, n: N, half: HALF }, ground,
    };
    worker.postMessage(job);
  });
}

const NAMES: Record<RoofKind, string> = {
  plat: 'Toit plat', monopente: 'Toit à une pente', 'deux-pans': 'Toit à deux pans', croupe: 'Toit à croupes', mansarde: 'Toit mansardé', complexe: 'Toit composé', inconnu: 'Toit non déterminé',
};
const WINDS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const fr = (v: number, d = 1): string => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** What is known of one roof, as lines of a reading. */
export function describeRoof(roof: Roof | null | undefined): [string, string][] {
  if (!roof || roof.method === 'bloc') return [['Toit', `non déterminé${roof?.note ? ` : ${roof.note}` : ''}. Dessiné plat, à la hauteur IGN.`]];
  const slopes = roof.faces.filter((f) => f.azimuth !== null && f.slope > 3).sort((a, b) => b.area - a.area).slice(0, 4);
  return [
    ['Toit', NAMES[roof.kind]],
    ['Égout', roof.gutter === null ? 'non lu' : `${fr(roof.gutter)} m NGF, ${fr(roof.gutter - roof.base)} m du sol`],
    ['Point haut', roof.ridge === null ? 'non lu' : `${fr(roof.ridge)} m NGF, ${fr(roof.ridge - roof.base)} m du sol`],
    ...slopes.map((f): [string, string] => [`Pan vers le ${WINDS[Math.round(f.azimuth! / 45) % 8]}`.replace('le est', 'l’est').replace('le ouest', 'l’ouest'), `${fr(f.slope, 0)}°, ${fr(f.area, 0)} m²`]),
    ['Couverture', roof.material ? `${roof.material} (déclarée, non vérifiée)` : 'non renseignée'],
    ['Accord avec le relevé', roof.rmse === null ? 'non mesuré' : `${fr(roof.coverage * 100, 0)} % du toit à moins de 50 cm`],
    ...(roof.note ? [['Attention', roof.note] as [string, string]] : []),
  ];
}

/** Share of the roofs drawn from their measured slopes. */
export const measuredShare = (list: Neighbour[]): number => list.filter((n) => n.roof && n.roof.method !== 'bloc').length;
