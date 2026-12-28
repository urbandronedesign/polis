/** The flow away from the page: the map first, then what the errors of the survey change in it. */

import { answer, doubt, prepare, type Answer, type Job } from './site';

export type Said = { type: 'map'; answer: Answer; ms: number } | { type: 'doubt'; sure: number[]; range: [number, number]; ms: number } | { type: 'error'; text: string };
const scope = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: Said): void };
scope.onmessage = ({ data }) => {
  try {
    let t = performance.now();
    const p = prepare(data);
    const got = answer(p);
    scope.postMessage({ type: 'map', answer: got, ms: performance.now() - t });
    t = performance.now();
    scope.postMessage({ type: 'doubt', ...doubt(p, got.ways), ms: performance.now() - t });
  } catch (e) {
    scope.postMessage({ type: 'error', text: (e as Error).message });
  }
};
