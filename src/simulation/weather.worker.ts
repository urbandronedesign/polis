/**
 * Loads the hourly weather away from the page, keeps it on this computer (a failure is never kept), and works out from
 * its 43 800 hours what the page shows of them.
 */

import { useGateway } from '../data/gateway';
import { windsOf, type Seasons } from './hour';
import { measured, modelled, type Where } from './weather-load';
import { meanSky, pack, realDays, unpack, type RealDays, type Weather } from './weather';

export interface WeatherJob { at: Where; kind: 'mesure' | 'modele'; key?: string | null }
export interface WeatherReady { bytes: Uint8Array; real: RealDays; sky: ReturnType<typeof meanSky>; winds: { seasons: Seasons; complete: number }[] }
export type WeatherAnswer = { ready: WeatherReady } | { lines: number } | { error: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<WeatherJob>) => void) | null; postMessage(m: WeatherAnswer, transfer?: Transferable[]): void };
const BOX = 'polis-meteo';
/** One entry a place (1 km) and a year: the next year brings a new file. */
const keyOf = ({ at, kind }: WeatherJob): string => `/polis-meteo/v1/${kind}/${at.codeInsee}/${at.lon.toFixed(2)},${at.lat.toFixed(2)}/${new Date().getUTCFullYear()}`;

/** The browser may refuse to keep anything: the weather is then loaded again next time. */
async function kept(key: string): Promise<Weather | null> {
  try {
    const hit = await (await caches.open(BOX)).match(key);
    return hit ? unpack(new Uint8Array(await hit.arrayBuffer())) : null;
  } catch {
    return null;
  }
}
async function keep(key: string, bytes: Uint8Array): Promise<void> {
  try {
    await (await caches.open(BOX)).put(key, new Response(bytes.slice()));
  } catch { /* see above */ }
}

scope.onmessage = async ({ data: job }) => {
  useGateway(job.key);
  try {
    const key = keyOf(job);
    let w = await kept(key);
    if (!w) {
      w = job.kind === 'mesure' ? await measured(job.at, (lines) => scope.postMessage({ lines })) : await modelled(job.at);
      await keep(key, pack(w));
    }
    const bytes = pack(w);
    scope.postMessage({ ready: { bytes, real: realDays(w), sky: meanSky(w, job.at.lon, job.at.lat), winds: windsOf(w) } }, [bytes.buffer as ArrayBuffer]);
  } catch (e) {
    const x = e as Error;
    scope.postMessage({ error: x.name === 'TimeoutError' ? 'le service ne répond pas' : x instanceof TypeError ? 'connexion impossible' : x.message });
  }
};
