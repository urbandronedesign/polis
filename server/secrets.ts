/**
 * Keeps a secret (the Cesium ion key; the assistant's keys, server/assistant.ts) encrypted by Windows for the current user account
 * (DPAPI), in a file outside the project. The key is never logged, nor put on a
 * command line. Elsewhere than Windows it is kept in memory until Polis stops.
 */

import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';

const PROTECT = (verb: 'Protect' | 'Unprotect') =>
  `$ErrorActionPreference='Stop';Microsoft.PowerShell.Utility\\Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${verb}($b,$null,'CurrentUser'))`;

/**
 * What Windows PowerShell inherits. Without `PSModulePath`: started from PowerShell 7, Polis would hand it the modules
 * of the other version, and it could no longer load its own.
 */
export const forPowerShell = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'));

function dpapi(verb: 'Protect' | 'Unprotect', data: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    const p = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', PROTECT(verb)], { env: forPowerShell(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 && out.trim() ? resolve(Buffer.from(out.trim(), 'base64')) : reject(new Error('Windows n’a pas pu chiffrer ou déchiffrer la clé'))));
    p.stdin.end(data.toString('base64'));
  });
}

/** A Cesium ion key is a signed token in three parts. */
export const looksLikeKey = (s: unknown): s is string => typeof s === 'string' && s.length < 4000 && /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(s);

/** Where each system keeps the files of a program, for the current account. */
export function appFolder(env: NodeJS.ProcessEnv = process.env, system: NodeJS.Platform = process.platform, home = homedir()): string {
  if (system === 'win32') return env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
  if (system === 'darwin') return path.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME ?? path.join(home, '.config');
}
/** Polis's own files on this computer, outside the project. */
export const dataDir = (): string => process.env.POLIS_DATA_DIR ?? path.join(appFolder(), 'Polis');

export class KeyStore {
  private memory: string | null = null;
  /** Grows at each change: a reading begun before it must not bring the old key back. */
  private turn = 0;
  readonly encrypted: boolean;
  private file: string;
  /** `null`: in memory only, never on the disk. */
  constructor(dir: string | null = dataDir(), name = 'cesium-key') {
    this.encrypted = dir !== null && process.platform === 'win32';
    this.file = path.join(dir ?? '', `${name}.dpapi`);
  }
  async set(key: string): Promise<void> {
    if (this.encrypted) {
      const sealed = await dpapi('Protect', Buffer.from(key));
      await mkdir(path.dirname(this.file), { recursive: true });
      await writeFile(this.file, sealed);
    }
    this.turn++;
    this.memory = key;
  }
  async get(): Promise<string | null> {
    if (this.memory || !this.encrypted) return this.memory;
    const turn = this.turn;
    let sealed: Buffer;
    try {
      sealed = await readFile(this.file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
    const key = (await dpapi('Unprotect', sealed)).toString();
    if (turn === this.turn) this.memory = key;
    return turn === this.turn ? key : this.memory;
  }
  async clear(): Promise<void> {
    this.turn++;
    this.memory = null;
    if (this.encrypted) await rm(this.file, { force: true });
  }
}

/** GET → { key, encrypted }; PUT { key }; DELETE. Mounted behind `onlyPolisPage`. */
export function keyRoute(storeOf: (req: IncomingMessage) => KeyStore) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const store = storeOf(req);
    const answer = (status: number, body: object) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === 'GET') return answer(200, { key: await store.get(), encrypted: store.encrypted });
      if (req.method === 'DELETE') {
        await store.clear();
        return answer(200, { key: null, encrypted: store.encrypted });
      }
      if (req.method !== 'PUT') return answer(405, { error: 'méthode refusée' });
      let raw = '';
      for await (const c of req) if ((raw += c).length > 8000) return answer(400, { error: 'texte trop long' });
      let key: unknown;
      try {
        key = (JSON.parse(raw) as { key?: unknown }).key;
      } catch { /* refused below */ }
      if (!looksLikeKey(key)) return answer(400, { error: 'ce texte n’a pas la forme d’une clé Cesium ion (elle commence par « eyJ » et contient deux points)' });
      await store.set(key);
      return answer(200, { key: null, encrypted: store.encrypted });
    } catch (e) {
      return answer(500, { error: (e as Error).message });
    }
  };
}
