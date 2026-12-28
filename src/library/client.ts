/** The library of this computer (server/library/route.ts), asked from the page. */

import type { ListedTalk } from '../chat/history';
import type { AssetInfo } from './asset';
import { MAX_BODY } from './container';

export interface ListedProject { id: string; name: string; parcel: string; at: [number, number]; head: number; savedAt: string; author: string; trashedAt: string | null; versions: number; conflicts: number }
export interface ListedVersion { n: number; mark: string; savedAt: string; author: string; kind: 'auto' | 'kept'; side: boolean }
export interface Copy { name: string; day: string; projects: number | null; aside: boolean }
export interface Saved { id: string; n: number; mark: string; conflict: boolean; trashed: boolean; missing: string[] }
export interface LastBackup { at: string; to: string; missing: number; sameDisk: boolean }
/** Where the library is. `dir` null: the choice is unreadable. `can`: this Polis can ask for a folder. */
export interface Place { dir: string | null; usual: boolean; can: boolean }
/** `before`: the folder left as it was. `missing`: files the library had already lost. `damaged`: files it had already damaged, still in `before`. */
export interface Moved { dir: string; before?: string; missing?: number; damaged?: number }
export interface Old { key: string; name: string; parcel: string; savedAt: string; versions: number; from: string; kind: 'library' | 'copy' | 'file'; beside: boolean; /** Files it brings, that the library lacks. */ files: number; /** Versions or parts that will be left out. */ unreadable: number }
/** `twice`: found again elsewhere, whole in `projects`, not in the library yet. */
export interface OldFound { projects: Old[]; known: number; twice: number; unread: { from: string; why: string }[]; cut: boolean }
/** `none`: this Polis has no library (shared with the lab, or without its server). `down`: it has one, that does not open. */
export type State = { is: 'none' } | { is: 'down'; why: string } | { is: 'open'; id: string; projects: ListedProject[]; names: string[]; damaged: string[]; trouble: string };

/** Refused by the library, in words for the person. */
export class Refused extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
/** The library did not answer. `name` tells it apart where a file may simply be missing (models.ts). */
export class Unreachable extends Error { override name = 'Unreachable'; }

type Query = Record<string, string | number | undefined>;

async function ask(method: string, path: string, q: Query = {}, body?: BodyInit): Promise<Response> {
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
  let r: Response;
  try {
    r = await fetch(`/api/library${path}${query.size ? `?${query}` : ''}`, { method, ...(body === undefined ? {} : { body }) });
  } catch {
    throw new Unreachable('Polis ne répond plus : rouvrez-le. Votre travail reste dans ce navigateur.');
  }
  if (r.ok) return r;
  const { error } = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status >= 500) throw new Unreachable(error ?? 'La bibliothèque ne répond pas.');
  throw new Refused(error ?? 'La bibliothèque a refusé cette demande.', r.status);
}
const json = async <T>(r: Promise<Response>): Promise<T> => (await (await r).json()) as T;
const id = encodeURIComponent;

export const library = {
  async state(): Promise<State> {
    try {
      const r = await ask('GET', '/');
      if (!r.headers.get('content-type')?.includes('json')) return { is: 'none' };
      return { is: 'open', ...((await r.json()) as { id: string; projects: ListedProject[]; names: string[]; damaged: string[]; trouble: string }) };
    } catch (e) {
      return e instanceof Refused && e.status === 404 ? { is: 'none' } : { is: 'down', why: (e as Error).message };
    }
  },
  save: async (text: string, project: string, q: { name?: string; author?: string; kind?: 'auto' | 'kept'; base?: number; mark?: string; own?: 1; create?: 1 }) => {
    const body = new Blob([text]);
    // Said here: a server that stops reading halfway looks like one that died.
    if (body.size > MAX_BODY) throw new Refused(`Ce projet est trop gros pour la bibliothèque (${Math.ceil(body.size / 1e6)} Mo, 8 au plus).`, 413);
    return json<Saved>(ask('PUT', `/projects/${id(project)}`, q, body));
  },
  read: async (project: string, n?: number) => (await json<{ text: string }>(ask('GET', `/projects/${id(project)}`, { n }))).text,
  versions: (project: string) => json<ListedVersion[]>(ask('GET', `/projects/${id(project)}/versions`)),
  settle: async (project: string, n: number) => void (await ask('POST', `/projects/${id(project)}/settle`, { n })),
  rename: async (project: string, name: string) => void (await ask('POST', `/projects/${id(project)}/rename`, { name })),
  trash: async (project: string, into: boolean) => void (await ask('POST', into ? '/trash' : '/restore', { project })),
  remove: async (project: string) => void (await ask('POST', `/projects/${id(project)}/remove`)),
  forget: async (name: string) => void (await ask('POST', '/forget', { name })),
  file: async (sha256: string) => (await ask('GET', `/assets/${sha256}`)).blob(),
  addFile: async (b: Blob, info: AssetInfo) => void (await ask('PUT', '/assets', { info: JSON.stringify(info) }, b)),
  copies: async () => (await json<{ copies: Copy[] }>(ask('GET', '/copies'))).copies,
  putBack: async (name: string) => void (await ask('POST', '/copies', { name })),
  /** `can`: this Polis can ask for a folder. */
  backups: () => json<{ can: boolean; last: LastBackup | null }>(ask('GET', '/backup')),
  /** The window asks for the folder. Null: the person gave up. */
  async backup(again: boolean): Promise<LastBackup | null> {
    const b = await json<Partial<LastBackup>>(ask('POST', '/backup', { again: again ? 1 : undefined }));
    return b.at ? (b as LastBackup) : null;
  },
  place: () => json<Place>(ask('GET', '/place')),
  /** The window asks for the folder. Null: the person gave up. */
  async move(usual: boolean): Promise<Moved | null> {
    const m = await json<Partial<Moved>>(ask('POST', '/place', { usual: usual ? 1 : undefined }));
    return m.dir ? (m as Moved) : null;
  },
  async old(inFolder: boolean): Promise<OldFound | null> {
    const f = await json<Partial<OldFound>>(ask('POST', '/old', { ask: inFolder ? 1 : undefined }));
    return f.projects ? (f as OldFound) : null;
  },
  chats: (o: { project?: string; parcel?: string; all?: 1; q?: string }) => json<ListedTalk[]>(ask('GET', '/chats', o)),
  chat: (key: string) => json<{ text: string; rev: number; title: string }>(ask('GET', `/chats/${id(key)}`)),
  saveChat: (key: string, text: string, rev: number) => json<{ rev: number }>(ask('PUT', `/chats/${id(key)}`, { rev }, new Blob([text]))),
  renameChat: async (key: string, name: string) => void (await ask('POST', `/chats/${id(key)}/rename`, { name })),
  removeChats: async (keys: string[]) => (await json<{ removed: number }>(ask('POST', '/chats', {}, JSON.stringify(keys)))).removed,
  takeOld: (key: string) => json<{ id: string; name: string; missing: number; /** Versions left out. */ unreadable: number; /** The latest was one of them. */ older: boolean }>(ask('POST', '/old/take', { key })),
  async takeBackup(): Promise<{ missing: number } | null> {
    const t = await json<{ taken?: true; missing?: number }>(ask('POST', '/takeback'));
    return t.taken ? { missing: t.missing ?? 0 } : null;
  },
};
export type Library = typeof library;
