/** The blocks are counted away from the page: one to three seconds on a school PC. */

import { blocksAround, type Around } from './blocks';

export type Ask = Parameters<typeof blocksAround>;
export type Answer = { ok: true; around: Around } | { ok: false; error: string };

self.onmessage = (e: MessageEvent<Ask>) => {
  let a: Answer;
  try { a = { ok: true, around: blocksAround(...e.data) }; } catch (x) { a = { ok: false, error: (x as Error).message }; }
  postMessage(a);
};
