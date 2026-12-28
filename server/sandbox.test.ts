import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findBlender } from './blender';
import { canBox, runBoxed } from './sandbox';

/** Ours: another server on this computer may be converting. */
const own = `polis.lecteur.${process.pid}.`;
const root = process.env.SystemRoot ?? 'C:\\Windows';
const boxes = () => readdirSync(path.join(process.env.LOCALAPPDATA!, 'Packages')).filter((f) => f.startsWith('polis.lecteur'));
let dir = '';
beforeAll(() => { dir = mkdtempSync(path.join(tmpdir(), 'polis-test-box-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const run = (exe: string, args: string[], seconds = 60, signal?: AbortSignal) => {
  const work = mkdtempSync(path.join(dir, 'w-'));
  return runBoxed({ exe, args, dir: work, env: { SystemRoot: root, SystemDrive: 'C:', TEMP: work, TMP: work }, memory: 1024 ** 3, seconds, signal });
};

describe.runIf(canBox)('the box', () => {
  it('is deleted after a run, a failure and a stop, and so is the lasting one of earlier versions', async () => {
    const mine = new Set<string>();
    const watch = setInterval(() => boxes().forEach((b) => mine.add(b)), 5);
    try {
      expect((await run(path.join(root, 'System32', 'where.exe'), ['/?'])).code).not.toBeNull();
      expect((await run(path.join(dir, 'missing.exe'), [])).code).toBeNull();
      // Waits for a minute if left alone.
      const waiting = [process.execPath, ['-e', 'setTimeout(() => {}, 100000)']] as const;
      const t = Date.now();
      expect((await run(waiting[0], [...waiting[1]], 3)).code).toBe(258);
      expect(Date.now() - t).toBeGreaterThan(3000);
      const stop = new AbortController();
      setTimeout(() => stop.abort(), 6000);
      expect((await run(waiting[0], [...waiting[1]], 90, stop.signal)).code).toBe(9);
      expect(Date.now() - t).toBeLessThan(50_000);
    } finally {
      clearInterval(watch);
    }
    const seen = [...mine].filter((b) => b.startsWith(own));
    expect(seen.length).toBeGreaterThan(2); // one each
    expect(boxes().filter((b) => b.startsWith(own) || b === 'polis.lecteur')).toEqual([]);
  }, 120_000);
});

// With the Python that comes with Blender. Says what was allowed, never what was read.
describe.runIf(process.env.POLIS_TEST_BLENDER)('from inside the box', () => {
  it('reaches its own folder, and neither the clipboard, other windows nor files of the user', async () => {
    const lib = path.join(path.dirname((await findBlender())!), path.basename(path.dirname((await findBlender())!)).replace(/^\D+/, ''), 'python', 'bin', 'python.exe');
    const out = path.join(dir, 'outside');
    mkdirSync(out);
    writeFileSync(path.join(out, 'a.txt'), 'x');
    const code = `
import ctypes, os
def t(name, f):
    try: f(); print(name + '=yes')
    except BaseException: print(name + '=no')
def write():
    with open('a.txt', 'w') as f: f.write('x')
def clip():
    u = ctypes.WinDLL('user32'); u.GetClipboardData.restype = ctypes.c_void_p
    if not u.OpenClipboard(None): raise OSError()
    h = u.GetClipboardData(13)
    u.CloseClipboard()
    if not h: raise OSError()
def desktop():
    u = ctypes.WinDLL('user32'); u.CreateDesktopW.restype = ctypes.c_void_p
    if not u.CreateDesktopW('polis-test', None, None, 0, 0x10000000, None): raise OSError()
t('own', write); t('clipboard', clip); t('desktop', desktop)
t('outside', lambda: open(${JSON.stringify(path.join(out, 'a.txt'))}).close()); t('home', lambda: os.listdir(${JSON.stringify(homedir())}))
t('public', lambda: os.listdir('C:/Users/Public')); t('programdata', lambda: os.listdir('C:/ProgramData'))
`;
    const r = await run(lib, ['-I', '-c', `exec(bytes.fromhex('${Buffer.from(code).toString('hex')}').decode())`]);
    const said = Object.fromEntries([...r.log.matchAll(/^(\w+)=(yes|no)\s*$/gm)].map((m) => [m[1], m[2]]));
    expect(said).toMatchObject({ own: 'yes', clipboard: 'no', desktop: 'no', outside: 'no', home: 'no', public: 'no', programdata: 'no' });
  }, 120_000);
});
