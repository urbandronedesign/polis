/** The files of this computer that the person points at (server/linked.ts), asked from the page. */

import type { Folder, Listed } from '../../server/linked';
import { Refused } from './files/kinds';

export type { Folder, Listed };
export interface Place { project: string | null; parcel: string }
export interface Shown { can: boolean; folder: Folder | null; lost?: { name: string; why: string }; /** The parcel had one before this project. */ offer?: { id: string; name: string } }

async function ask(method: string, path: string, q: Record<string, string | null>, body?: string, signal?: AbortSignal): Promise<Response> {
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  const r = await fetch(`/api/linked${path}?${query}`, { method, signal, ...(body === undefined ? {} : { body }) }).catch((e: unknown) => {
    if (signal?.aborted) throw e;
    throw new Refused('Polis ne répond plus : rouvrez-le.');
  });
  if (r.ok) return r;
  throw new Refused(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Ce Polis ne peut pas ouvrir un chemin.');
}
const fileOf = async (r: Response): Promise<File> => new File([await r.blob()], decodeURIComponent(r.headers.get('X-Polis-Name') ?? ''));
const at = (p: Place) => ({ project: p.project, parcel: p.parcel });

export const linked = {
  show: async (p: Place): Promise<Shown> => (await ask('GET', '/', at(p))).json() as Promise<Shown>,
  choose: async (p: Place): Promise<Folder | null> => ((await (await ask('POST', '/choose', at(p))).json()) as { folder?: Folder }).folder ?? null,
  /** A path typed or pasted by the person: a file, or a folder that is then linked. */
  path: async (text: string, p: Place): Promise<File | Folder> => {
    const r = await ask('POST', '/path', at(p), text);
    return r.headers.has('X-Polis-Name') ? fileOf(r) : ((await r.json()) as { folder: Folder }).folder;
  },
  unlink: async (p: Place): Promise<void> => { await ask('POST', '/unlink', at(p)); },
  /** The folder linked to the parcel goes to the project open on it. */
  keep: async (p: Place): Promise<void> => { await ask('POST', '/keep', at(p)); },
  file: async (list: string, n: number, signal?: AbortSignal): Promise<File> => fileOf(await ask('GET', '/file', { list, n: String(n) }, undefined, signal)),
};

/** The paths a text is made of, one a line, and nothing else; null for any other text. */
export function pathsIn(text: string): string[] | null {
  if (text.length > 8000) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // A network path or a web-style one is refused by the server: still a path, and no question to send to a model.
  const one = (l: string) => /^"?\\\\[^"\t]+"?$/.test(l) || /^file:\/\/\S+$/i.test(l) || /^"?[a-z]:[\\/][^"<>|?*\t]*"?$/i.test(l) || /^"?\/(?:Users|home|Volumes|media|mnt)\/[^"\t]+"?$/.test(l);
  return lines.length && lines.length <= 10 && lines.every(one) ? lines : null;
}
