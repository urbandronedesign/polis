/** Counts the trees seen, floor by floor, away from the page. A newer question stops the one under way. */

import { breatheEvery, Stopped } from '../../simulation/engine';
import type { Around, Drawn } from '../facades/world';
import { ViewEngine, type Hit, type V3 } from '../views/engine';
import { seenFrom, type FloorSeen, type Station, type Target } from './seen';

export type Ask = { type: 'site'; site: Around } | { type: 'project'; project: Drawn }
  | { type: 'count'; id: number; stations: Station[]; targets: Target[]; leaf: boolean; /** With the project (true), today (false). */ states: boolean[] }
  | { type: 'pick'; id: number; o: V3; d: V3; project: boolean };
export type Answer = { type: 'seen'; id: number; project: boolean; floors: FloorSeen[] } | { type: 'step'; id: number; done: number; all: number }
  | { type: 'pick'; id: number; hit: Hit | null } | { type: 'error'; id: number; text: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer): void };
const engine = new ViewEngine();
const waiting: Ask[] = [];
let [ready, running] = [false, false];
const channel = new MessageChannel();
let resume = (): void => {};
channel.port1.onmessage = () => resume();
const breathe = breatheEvery(() => waiting.length > 0, () => new Promise<void>((r) => { resume = r; channel.port2.postMessage(0); }));

async function work(): Promise<void> {
  if (running) return;
  running = true;
  while (waiting.length) {
    const a = waiting.shift()!;
    if (waiting.some((b) => b.type === a.type)) continue;
    try {
      if (a.type === 'site') { engine.setAround(a.site); ready = true; }
      else if (!ready) continue;
      else if (a.type === 'project') engine.setProject(a.project);
      else if (a.type === 'pick') scope.postMessage({ type: 'pick', id: a.id, hit: engine.pick(a.o, a.d, a.project) });
      else {
        const all = a.states.length * a.stations.length;
        let done = 0;
        for (const project of a.states) {
          const floors: FloorSeen[] = [];
          for (const s of a.stations) {
            floors.push(await seenFrom(engine, s, a.targets, a.leaf, project, breathe));
            scope.postMessage({ type: 'step', id: a.id, done: ++done, all });
          }
          scope.postMessage({ type: 'seen', id: a.id, project, floors });
        }
      }
    } catch (e) {
      if (!(e instanceof Stopped)) scope.postMessage({ type: 'error', id: a.type === 'count' || a.type === 'pick' ? a.id : 0, text: (e as Error).message });
    }
  }
  running = false;
}
scope.onmessage = ({ data }) => {
  // What is under the finger is told in the middle of a count, which it does not disturb.
  if (data.type === 'pick' && running && ready && !waiting.length) return scope.postMessage({ type: 'pick', id: data.id, hit: engine.pick(data.o, data.d, data.project) });
  waiting.push(data);
  void work();
};
