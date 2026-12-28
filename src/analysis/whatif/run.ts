/**
 * The engines that exist, run twice in their own workers. Each run has its own worker: to stop, the worker is ended, and its
 * memory comes back. Nothing is calculated here.
 */

import type { Cells } from '../facades/cells';
import type { Job as WallJob } from '../facades/engine';
import type { Answer as WallAnswer, Ask as WallAsk, SentLayer as WallLayer } from '../facades/worker';
import type { Around, Drawn } from '../facades/world';
import type { Job as WindJob, Wind } from '../windfield/site';
import type { Said } from '../windfield/worker';
import type { Job, ProjectShape, Surroundings } from '../../simulation/engine';
import type { Receivers } from '../../simulation/receivers';
import type { Answer, Ask, SentLayer } from '../../simulation/worker';

export type Share = (v: number) => void;
export const stopped = () => new DOMException('arrêté', 'AbortError');

/** One worker until its answer, a failure, or the person's « Arrêter ». */
function talk<M, T>(w: Worker, signal: AbortSignal, begin: () => void, hear: (m: M, done: (t: T) => void, fail: (text: string) => void) => void): Promise<T> {
  return new Promise<T>((done, no) => {
    const end = (f: () => void) => { w.terminate(); signal.removeEventListener('abort', halt); f(); };
    const halt = () => end(() => no(stopped()));
    if (signal.aborted) return halt();
    signal.addEventListener('abort', halt);
    w.onerror = () => end(() => no(new Error('calcul interrompu par le navigateur')));
    w.onmessage = ({ data }: MessageEvent<M>) => hear(data, (t) => end(() => done(t)), (text) => end(() => no(new Error(text))));
    begin();
  });
}

/** One assumption for the ground maps. The second may keep the site of the first: only its job is then sent. */
export interface GroundStep { site: Surroundings; project: ProjectShape; job: Omit<Job, 'id'> }
export interface GroundPair { cells: Receivers; a: SentLayer; b: SentLayer }
export function onGround(steps: [GroundStep, GroundStep], signal: AbortSignal, share: Share): Promise<GroundPair> {
  const w = new Worker(new URL('../../simulation/worker.ts', import.meta.url), { type: 'module' });
  const post = (a: Ask) => w.postMessage(a);
  const send = (k: 0 | 1) => {
    const s = steps[k];
    if (!k || s.site !== steps[0].site) { post({ type: 'site', site: s.site }); post({ type: 'project', project: s.project }); }
    post({ type: 'job', job: { ...s.job, id: k + 1 } });
  };
  let first: SentLayer | null = null;
  return talk<Answer, GroundPair>(w, signal, () => send(0), (m, done, fail) => {
    if (m.type === 'error') return fail(m.text);
    if (m.type !== 'result') return;
    const { id, coarse, layers } = m.result;
    share((id - 1) / 2 + (coarse ? 0.1 : 0.5));
    if (coarse) return;
    const sol = layers.find((l) => l.group === 'sol');
    if (!sol) return fail('sol non calculé');
    if (!first) { first = sol; return send(1); }
    // Same parcel, same terrain: the grids are the same cell for cell. Checked all the same.
    if (!first.receivers || sol.values.length !== first.values.length) return fail('les deux grilles ne se superposent pas');
    done({ cells: first.receivers, a: first, b: sol });
  });
}

export interface WallPair { cells: Map<string, Cells>; a: WallLayer[]; b: WallLayer[] }
export function onWalls(site: Around, project: Drawn, jobs: [Omit<WallJob, 'id'>, Omit<WallJob, 'id'>], signal: AbortSignal, share: Share): Promise<WallPair> {
  const w = new Worker(new URL('../facades/worker.ts', import.meta.url), { type: 'module' });
  const post = (a: WallAsk) => w.postMessage(a);
  const cells = new Map<string, Cells>();
  let first: WallLayer[] | null = null;
  return talk<WallAnswer, WallPair>(w, signal, () => {
    post({ type: 'site', site });
    post({ type: 'project', project });
    post({ type: 'job', job: { ...jobs[0], id: 1 } });
  }, (m, done, fail) => {
    if (m.type === 'error') return fail(m.text);
    const { id, coarse, layers } = m.result;
    for (const l of layers) if (l.cells) cells.set(l.key, l.cells);
    share((id - 1) / 2 + (coarse ? 0.1 : 0.5));
    if (coarse) return;
    if (!first) { first = layers; return post({ type: 'job', job: { ...jobs[1], id: 2 } }); }
    done({ cells, a: first, b: layers });
  });
}

export interface WindPair { actuel: Wind; projet: Wind | null }
export function windOnce(job: WindJob, signal: AbortSignal, share: Share): Promise<WindPair> {
  const w = new Worker(new URL('../windfield/worker.ts', import.meta.url), { type: 'module' });
  const got: Partial<Record<'actuel' | 'projet', Wind>> = {};
  return talk<Said, WindPair>(w, signal, () => w.postMessage(job), (m, done, fail) => {
    if (m.type === 'share') share(m.share);
    else if (m.type === 'wind') got[m.state] = m.wind;
    else if (m.type === 'error') fail(m.text);
    else if (!got.actuel) fail('aucun résultat');
    else done({ actuel: got.actuel, projet: got.projet ?? null });
  });
}
/** One direction after the other: two at once would take the memory of the smaller computers. */
export async function windTwice(job: WindJob, from: [number, number], signal: AbortSignal, share: Share): Promise<[WindPair, WindPair]> {
  const a = await windOnce({ ...job, from: from[0] }, signal, (v) => share(v / 2));
  const b = await windOnce({ ...job, from: from[1] }, signal, (v) => share(0.5 + v / 2));
  return [a, b];
}
