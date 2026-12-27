/** Runs the engine away from the page. One calculation at a time: a newer request stops the one under way. */

import { breatheEvery, Engine, Stopped, type Job, type Layer, type PointQuery, type PointReading, type ProjectShape, type Result, type Surroundings } from './engine';
import type { Receivers } from './receivers';

export type Ask =
  | { type: 'site'; site: Surroundings }
  | { type: 'project'; project: ProjectShape }
  | { type: 'job'; job: Job }
  | { type: 'stop' }
  | { type: 'point'; id: number; q: PointQuery };
/** `receivers` null: the same cells as those already sent under this key. */
export type SentLayer = Omit<Layer, 'receivers'> & { receivers: Receivers | null };
export type Sent = Omit<Result, 'layers'> & { layers: SentLayer[] };
export type Answer = { type: 'result'; result: Sent } | { type: 'done'; id: number } | { type: 'point'; id: number; reading: PointReading } | { type: 'error'; id: number; text: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer): void };
const engine = new Engine();
let ready = false;
let waiting: Ask[] = [];
let running = false;
let known = new Set<string>();
function send(r: Result): void {
  const layers = r.layers.map((l) => ({ ...l, receivers: known.has(l.key) ? null : l.receivers }));
  const old = [...known].filter((k) => !k.startsWith('projet'));
  known = new Set([...old, ...r.layers.map((l) => l.key)]);
  scope.postMessage({ type: 'result', result: { ...r, layers } });
}

const channel = new MessageChannel();
let resume = (): void => {};
channel.port1.onmessage = () => resume();
/** Lets messages in; a timer would sleep at least 4 ms. */
const pause = () => new Promise<void>((r) => { resume = r; channel.port2.postMessage(0); });
/** Anything but a question about a point makes the present work useless, except a drag's quick step, which is let finish. */
let quick = false;
const breathe = breatheEvery(() => !quick && waiting.some((a) => a.type !== 'point'), pause);

async function work(): Promise<void> {
  if (running) return;
  running = true;
  while (waiting.length) {
    const a = waiting.shift()!;
    // Only the last of several drawings or requests matters.
    if ((a.type === 'project' || a.type === 'job' || a.type === 'site') && waiting.some((b) => b.type === a.type)) continue;
    try {
      if (a.type === 'site') { engine.setSurroundings(a.site); known.clear(); ready = true; }
      else if (a.type === 'project') engine.setProject(a.project);
      else if (a.type === 'point' && ready) scope.postMessage({ type: 'point', id: a.id, reading: engine.point(a.q) });
      else if (a.type === 'job' && ready) {
        quick = a.job.live;
        send(await engine.run(a.job, true, breathe));
        quick = false;
        if (!a.job.live) {
          send(await engine.run(a.job, false, breathe));
          scope.postMessage({ type: 'done', id: a.job.id });
        }
      }
    } catch (e) {
      quick = false;
      if (e instanceof Stopped) continue;
      scope.postMessage({ type: 'error', id: a.type === 'job' ? a.job.id : a.type === 'point' ? a.id : 0, text: (e as Error).message });
    }
  }
  running = false;
}
scope.onmessage = ({ data }) => {
  // Someone is waiting for a point: answered in the middle of a calculation, which it does not disturb.
  if (data.type === 'point' && ready && running) return scope.postMessage({ type: 'point', id: data.id, reading: engine.point(data.q) });
  waiting.push(data);
  void work();
};
