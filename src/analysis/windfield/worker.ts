/** Runs the solver away from the page. One job for one worker: to stop it, end the worker. */

import { solve, type Job, type Wind } from './site';

export type Said = { type: 'share'; share: number } | { type: 'wind'; state: 'actuel' | 'projet'; wind: Wind } | { type: 'end' } | { type: 'error'; text: string };
const scope = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: Said, transfer?: Transferable[]): void };

scope.onmessage = ({ data }) => {
  try {
    let last = 0;
    solve(data, (share) => { if (share - last > 0.04) scope.postMessage({ type: 'share', share: (last = share) }); },
      (state, wind) => scope.postMessage({ type: 'wind', state, wind }, [wind.ratio, wind.blind, wind.arrows, wind.heights].map((a) => a.buffer as ArrayBuffer)));
    scope.postMessage({ type: 'end' });
  } catch (e) {
    scope.postMessage({ type: 'error', text: (e as Error).message });
  }
};
