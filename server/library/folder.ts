/**
 * Where the library is. Not beside the settings: on Windows that folder follows the account from PC to PC, and
 * hundreds of megabytes would travel at each login. Never on a network drive: SQLite's file gets damaged there.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** True only in the built app: a development server keeps its library apart from the person's projects. */
const BUILT = (import.meta as { env?: { PROD?: boolean } }).env?.PROD === true;

export function libraryDir(env: NodeJS.ProcessEnv = process.env, system: NodeJS.Platform = process.platform, home = homedir(), built = BUILT): string {
  if (env.POLIS_DATA_DIR) return path.join(env.POLIS_DATA_DIR, 'library');
  const folder = system === 'win32' ? env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    : system === 'darwin' ? path.join(home, 'Library', 'Application Support') : env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return path.join(folder, 'Polis', built ? 'library' : 'library-dev');
}

/** Where the copies are, without touching anything: `dir` may belong to another program. */
export function copiesFound(dir: string): string {
  const at = `${dir}-copies`;
  const before = path.join(dir, 'copies'); // where the first version kept them
  return !existsSync(at) && existsSync(before) ? before : at;
}
/** The copies of each day stand beside the library, not in it: whoever deletes one folder still has the other. For the
 *  library in use only: it moves them there. */
export function copiesDir(dir: string): string {
  const [at, found] = [`${dir}-copies`, copiesFound(dir)];
  if (found !== at) try { renameSync(found, at); } catch { return found; }
  return at;
}

const REMOTE = /^(?:smb|cifs|nfs|afp|webdav|9p|fuse\.sshfs|fuse\.rclone|davfs|ncpfs)/i;

/** `dir` with its links followed. `mounts`: what the system says of its disks, given by tests. */
export function onNetwork(dir: string, system: NodeJS.Platform = process.platform, mounts?: string): boolean {
  // A drive letter that stands for a network folder is followed to its real name, which begins the same way.
  if (system === 'win32') return /^\\\\(?![?.]\\(?!UNC\\))/i.test(dir);
  let text = mounts;
  try {
    text ??= system === 'darwin' ? execFileSync('/sbin/mount', { encoding: 'utf8' }) : readFileSync('/proc/mounts', 'utf8');
  } catch {
    return false; // cannot be told: not a reason to refuse to work
  }
  const all = text.split('\n').flatMap((l): [string, string][] => {
    const m = system === 'darwin' ? / on (.+) \((\w+)/.exec(l) : /^\S+ (\S+) (\S+)/.exec(l);
    return m ? [[m[1].replace(/\\(\d{3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8))), m[2]]] : [];
  }).filter(([at]) => dir === at || dir.startsWith(at.endsWith('/') ? at : `${at}/`)).sort((a, b) => b[0].length - a[0].length);
  return !!all[0] && REMOTE.test(all[0][1]);
}

/** The real place of a folder that may not exist yet. */
export function realPlace(dir: string): string {
  let at = path.resolve(dir);
  while (!existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  // A drive that is not there: named as it was given.
  return existsSync(at) ? path.join(realpathSync.native(at), path.relative(at, path.resolve(dir))) : path.resolve(dir);
}
