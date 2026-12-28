/** One walk, one answer, away from the page. Stopped by ending the worker. */

import { run, type Answer, type Ask } from './shade';

export type Told = { ok: Answer } | { error: string };
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Told): void };
scope.onmessage = ({ data }) => {
  try { scope.postMessage({ ok: run(data) }); } catch (e) { scope.postMessage({ error: (e as Error).message }); }
};
