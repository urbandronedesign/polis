/**
 * The last look before a question leaves: preparing files takes time, and what the person read above
 * « Envoyer » must still be what happens. Pure, unit-tested.
 */

import type { ChatFile } from './model';

export interface Leaving {
  /** `Choice.to` and `Choice.model`. */
  to: string;
  model: string;
  /** Files of the tray, then those already in the conversation. */
  files: readonly ChatFile[];
  /** The conversation itself: another one may have been started. */
  talk: object;
}

/** What is no longer as the person saw it; null when all is the same. */
export function changedSince(seen: Leaving, now: Leaving): 'talk' | 'where' | 'files' | null {
  if (seen.talk !== now.talk) return 'talk';
  if (seen.to !== now.to || seen.model !== now.model) return 'where';
  return seen.files.length !== now.files.length || seen.files.some((f, i) => f !== now.files[i] || f.gone) ? 'files' : null;
}

/** What stays in the tray once `sent` has left: a file still being read, or refused, was not sent. */
export const notSent = <R extends { file?: ChatFile }>(rows: R[], sent: readonly ChatFile[]): R[] => rows.filter((r) => !r.file || !sent.includes(r.file));
