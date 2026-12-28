/** The year's light for the kWh: hourly weather through the loader of « Soleil et climat », which keeps it on this computer, or a cloudless sky. */

import type { MeanSky } from '../../simulation/engine';
import { clearSky } from '../../simulation/sky';
import { clearMean, unpack } from '../../simulation/weather';
import type { WeatherAnswer } from '../../simulation/weather.worker';

export interface Light { sky: MeanSky; words: string }
interface Where { lon: number; lat: number; alt: number | null; codeInsee: string }

/** One request a place, shared by the walls and the roofs; forgotten when it failed. */
const asked = new Map<string, Promise<Light>>();
export function measuredLight(at: Where): Promise<Light> {
  // As in « Soleil et climat »: the stations in Paris, the model elsewhere, whose file is a hundred times lighter.
  const kind = at.codeInsee.startsWith('75') ? 'mesure' : 'modele';
  const key = `${kind} ${at.lon.toFixed(2)} ${at.lat.toFixed(2)}`;
  let got = asked.get(key);
  if (!got) {
    got = new Promise<Light>((done, no) => {
      const w = new Worker(new URL('../../simulation/weather.worker.ts', import.meta.url), { type: 'module' });
      const end = (f: () => void) => { w.terminate(); f(); };
      w.onerror = () => end(() => no(new Error('lecture interrompue')));
      w.onmessage = ({ data }: MessageEvent<WeatherAnswer>) => {
        if ('lines' in data) return;
        if ('error' in data) return end(() => no(new Error(data.error)));
        const info = unpack(data.ready.bytes);
        const { sky } = data.ready;
        if (!sky || !info) return end(() => no(new Error('rayonnement non mesuré assez souvent')));
        const station = info.sunStation ?? info.station;
        end(() => done({ sky, words: `Rayonnement ${info.kind === 'mesure' ? `mesuré à ${station?.name ?? 'la station'}${station ? ` (${Math.round(station.km)} km)` : ''}` : 'estimé par un modèle météo (maille d’environ 25 km)'}, ${info.from} à ${info.to}. Source : ${info.source}.` }));
      };
      w.postMessage({ kind, at });
    });
    asked.set(key, got);
    got.catch(() => asked.delete(key));
  }
  return got;
}
export const clearLight = (lon: number, lat: number, metres: number): Light => ({ sky: clearMean((a, d) => clearSky(a, d, metres), lon, lat), words: 'Ciel toujours sans nuage (modèle ESRA) : plus que dans la réalité.' });
