/** Runs the views away from the page: a coarse answer, then a fine one; a newer request stops the one under way. */

import { breatheEvery, Stopped } from '../../simulation/engine';
import type { Around, Drawn } from '../facades/world';
import { ViewEngine, type Hit, type Look, type Seen, type V3 } from './engine';

export type Ask = { type: 'site'; site: Around } | { type: 'project'; project: Drawn } | { type: 'look'; look: Look } | { type: 'pick'; id: number; o: V3; d: V3; project: boolean };
export type Answer = { type: 'seen'; seen: Seen } | { type: 'pick'; id: number; hit: Hit | null } | { type: 'refused'; id: number; text: string } | { type: 'error'; id: number; text: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer): void };
const engine = new ViewEngine();
let waiting: Ask[] = [];
let [ready, running, known] = [false, false, ''];
const channel = new MessageChannel();
let resume = (): void => {};
channel.port1.onmessage = () => resume();
const pause = () => new Promise<void>((r) => { resume = r; channel.port2.postMessage(0); });
const breathe = breatheEvery(() => waiting.length > 0, pause);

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
        const text = engine.refuse(a.look);
        if (text) { scope.postMessage({ type: 'refused', id: a.look.id, text }); continue; }
        for (const coarse of [true, false]) {
          const seen = await engine.run(a.look, coarse, breathe);
          const { key } = seen.walls;
          scope.postMessage({ type: 'seen', seen: { ...seen, walls: { ...seen.walls, cells: key === known ? null : seen.walls.cells } } });
          if (!coarse) known = key;
        }
      }
    } catch (e) {
      if (!(e instanceof Stopped)) scope.postMessage({ type: 'error', id: a.type === 'look' ? a.look.id : 0, text: (e as Error).message });
    }
  }
  running = false;
}
scope.onmessage = ({ data }) => {
  // What is under the pointer is told in the middle of a calculation, which it does not disturb: it may be a neighbour's wall, and change nothing.
  if (data.type === 'pick' && running && ready && !waiting.length) return scope.postMessage({ type: 'pick', id: data.id, hit: engine.pick(data.o, data.d, data.project) });
  waiting.push(data);
  void work();
};
