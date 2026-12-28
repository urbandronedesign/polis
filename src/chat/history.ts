/**
 * A conversation as it is kept in the library of this computer: what was shown, once the checks were done. A sentence
 * that was withheld is not in it, only the reason. No DOM; the server reads it with the same function (server/library/chats.ts).
 *
 * Opened again, it is something said on a day: its extracts are shown with that date, and back no new sentence. The
 * model has to read the rules again (reopen.ts).
 */

import type { RuleAnswer } from './answers';
import { plainText, REFUSED, type Checked, type Piece, type Refusal } from './guard';
import type { ChatSource } from './tools';

export interface SavedTurn {
  at: string;
  /** Open when it was asked; empty when none was. */
  parcel: string;
  question: string;
  /** Title of the method followed. */
  method: string;
  /** Names only: the files themselves are not kept. */
  files: string[];
  /** Name of the model. */
  by: string;
  /** Titles of the tools it used. */
  steps: string[];
  checked: Checked;
  sources: ChatSource[];
  rule: RuleAnswer | null;
  /** What Polis said under the answer. */
  notes: string[];
}
export interface Talk {
  v: 1;
  /** The library's project, or null: then it belongs to the parcel. */
  project: string | null;
  parcel: string;
  turns: SavedTurn[];
  /** Who has received it (`Choice.to`). */
  readers: string[];
  joined: boolean;
  /** The student's notes were read in it. */
  own: boolean;
  /** Tokens it cost at a paid service: the limit holds for the whole conversation. */
  paid: number;
}
export interface ListedTalk { id: string; title: string; parcel: string; /** Name of its project; null: none, or gone. */ project: string | null; by: string; updatedAt: string; turns: number }

/** Characters of one conversation. Several hundred questions. */
export const MAX_TALK = 4_000_000;
export const MAX_TITLE = 120;
export const CHAT_ID = /^[\da-f]{32}$/;
export const newId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const newTalk = (): Talk => ({ v: 1, project: null, parcel: '', turns: [], readers: [], joined: false, own: false, paid: 0 });

const line = (s: string) => s.replace(/\s+/g, ' ').trim();
export const titleOf = (t: Talk): string => {
  const first = t.turns[0];
  const s = line(first ? first.question || first.method : '');
  return s.length > MAX_TITLE ? `${s.slice(0, MAX_TITLE - 1).trimEnd()}…` : s || 'Sans titre';
};
/** Without accents or capitals, for the search. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’]/g, "'").toLowerCase();
export const wordsOf = (t: Talk): string => fold(t.turns.map((x) => [x.question, x.method, plainText(x.checked), ...(x.rule?.extracts ?? []).map((s) => s.quote ?? ''), ...x.files].join('\n')).join('\n'));

/** The text just before a quote was for the model only. */
export const kept = (list: ChatSource[]): ChatSource[] => list.map(({ before: _, ...s }) => s);

// --- reading it back: only what is expected is taken ---------------------------

type Any = Record<string, unknown>;
const isObject = (v: unknown): v is Any => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 20_000): string => (typeof v === 'string' ? v.slice(0, max) : '');
const list = <T>(v: unknown, one: (x: unknown) => T | null, max = 2000): T[] => (Array.isArray(v) ? v.slice(0, max).map(one).filter((x) => x !== null) : []);
const words = (v: unknown): string[] => list(v, (x) => str(x) || null);
const when = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

const KINDS: readonly string[] = ['extrait', 'zonage', 'plan', 'donnee'];
const TEXTS = ['quote', 'scope', 'value', 'article', 'document', 'url', 'status'] as const;
function source(v: unknown): ChatSource | null {
  if (!isObject(v) || !KINDS.includes(str(v.kind))) return null;
  const s: ChatSource = { kind: v.kind as ChatSource['kind'], parcelId: str(v.parcelId, 60), label: str(v.label) };
  for (const k of TEXTS) if (typeof v[k] === 'string') s[k] = str(v[k]);
  if (Number.isInteger(v.page)) s.page = v.page as number;
  if (Array.isArray(v.conditions)) s.conditions = words(v.conditions);
  return s;
}
function piece(v: unknown): Piece | null {
  if (!isObject(v)) return null;
  if (v.refused !== undefined) return Object.hasOwn(REFUSED, str(v.refused)) ? { refused: v.refused as Refusal } : null;
  return typeof v.text === 'string' ? { text: str(v.text), ...(v.official === true ? { official: true } : {}) } : null;
}
function turn(v: unknown): SavedTurn | null {
  if (!isObject(v) || !isObject(v.checked)) return null;
  const at = when(v.at);
  if (!at) return null;
  const c = v.checked;
  return {
    at, parcel: str(v.parcel, 60), question: str(v.question), method: str(v.method, 200), files: words(v.files), by: str(v.by, 200), steps: words(v.steps), notes: words(v.notes),
    checked: { lines: list(c.lines, (l) => (Array.isArray(l) ? list(l, piece) : null)), cited: list(c.cited, source), conditions: words(c.conditions), files: [] },
    sources: list(v.sources, source),
    rule: isObject(v.rule) ? { extracts: list(v.rule.extracts, source), missing: words(v.rule.missing) } : null,
  };
}
/** Null: not a conversation of Polis. */
export function readTalk(text: string): Talk | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObject(v) || v.v !== 1) return null;
  const turns = list(v.turns, turn);
  if (!turns.length) return null;
  return { v: 1, project: /^[\da-f-]{36}$/.test(str(v.project)) ? str(v.project) : null, parcel: str(v.parcel, 60), turns, readers: words(v.readers), joined: v.joined === true, own: v.own === true, paid: Number.isSafeInteger(v.paid) && (v.paid as number) > 0 ? (v.paid as number) : 0 };
}
