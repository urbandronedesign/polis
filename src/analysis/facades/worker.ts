/** Runs the calculation away from the page: a coarse answer, then a fine one; a newer request stops the one under way. */

import { breatheEvery, Stopped } from '../../simulation/engine';
import type { Cells } from './cells';
import { FaceEngine, type Job, type Layer, type Result } from './engine';
import type { Around, Drawn } from './world';

export type Ask = { type: 'site'; site: Around } | { type: 'project'; project: Drawn } | { type: 'job'; job: Job } | { type: 'stop' };
/** `cells` null: those already sent under this key. */
export type SentLayer = Omit<Layer, 'cells'> & { cells: Cells | null };
export type Sent = Omit<Result, 'layers'> & { layers: SentLayer[] };
export type Answer = { type: 'result'; result: Sent } | { type: 'error'; id: number; text: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer): void };
const engine = new FaceEngine();
let ready = false;
let waiting: Ask[] = [];
let running = false;
let known = new Set<string>();

const channel = new MessageChannel();
let resume = (): void => {};
channel.port1.onmessage = () => resume();
const pause = () => new Promise<void>((r) => { resume = r; channel.port2.postMessage(0); });
const breathe = breatheEvery(() => waiting.length > 0, pause);

function send(r: Result): void {
  const layers = r.layers.map((l) => ({ ...l, cells: known.has(l.key) ? null : l.cells }));
  known = new Set([...[...known].filter((k) => !k.startsWith('projet')), ...r.layers.map((l) => l.key)]);
  scope.postMessage({ type: 'result', result: { ...r, layers } });
}
async function work(): Promise<void> {
  if (running) return;
  running = true;
  while (waiting.length) {
    const a = waiting.shift()!;
    if (waiting.some((b) => b.type === a.type)) continue;
    try {
      if (a.type === 'site') { engine.setAround(a.site); known.clear(); ready = true; }
      else if (a.type === 'project' && ready) engine.setProject(a.project);
      else if (a.type === 'job' && ready) for (const coarse of [true, false]) send(await engine.run(a.job, coarse, breathe));
    } catch (e) {
      if (!(e instanceof Stopped)) scope.postMessage({ type: 'error', id: a.type === 'job' ? a.job.id : 0, text: (e as Error).message });
    }
  }
  running = false;
}
scope.onmessage = ({ data }) => { waiting.push(data); void work(); };
