import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { writeProject } from '../../src/library/container';
import { backupPlace, backupToTake, folders, lastBackup, makeBackup, takeBackup } from './backup';
import { copies } from './keep';
import { Library } from './library';

const TEXT = writeProject({ project: { format: 'polis', version: 1, savedAt: '', parcel: { id: '75111 AP 0015', at: [2, 48] }, drawing: null, brief: null, streetWidthM: null }, models: [], assets: [] });
let root = '';
const open: Library[] = [];
const lib = (name: string) => { const l = new Library(path.join(root, name, 'library'), { reserve: 0 }); open.push(l); return l; };
beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'polis-backup-')); });
afterEach(() => {
  folders.pick = null;
  for (const l of open.splice(0)) try { l.close(); } catch { /* closed by the test */ }
  rmSync(root, { recursive: true, force: true });
});

it('copies the library to the folder chosen, and another computer takes it back under a new identity', async () => {
  const a = lib('a');
  a.saveProject({ text: TEXT, name: 'Halle', kind: 'kept' });
  folders.pick = async () => root;
  const to = (await backupPlace(a.dir, false))!;
  expect(to).toBe(path.join(root, 'Sauvegarde Polis'));
  expect(await makeBackup(a, to)).toMatchObject({ to, missing: 0, sameDisk: true });
  expect(lastBackup(a.dir)?.to).toBe(to);
  expect(await backupPlace(a.dir, true)).toBe(to);

  const b = lib('b');
  b.saveProject({ text: TEXT, name: 'Autre', kind: 'kept' });
  await takeBackup(b.dir, (await backupToTake(b.dir))!, () => b.close());
  const again = lib('b');
  expect(again.projects().map((p) => p.name)).toEqual(['Halle']);
  expect(again.id()).not.toBe(a.id());
  // What was there can come back, and the other computer's backup is not written over.
  expect(copies(b.dir).filter((c) => c.aside).map((c) => c.projects)).toEqual([1]);
  await expect(makeBackup(again, to)).rejects.toThrow('autre bibliothèque');
});

it('refuses the library’s own folder and a folder without a backup, and does nothing when the person gives up', async () => {
  const a = lib('a');
  folders.pick = async () => a.dir;
  await expect(backupPlace(a.dir, false)).rejects.toThrow('autre dossier');
  folders.pick = async () => root;
  await expect(backupToTake(a.dir)).rejects.toThrow('ne contient pas');
  folders.pick = async () => null;
  expect([await backupPlace(a.dir, false), await backupToTake(a.dir)]).toEqual([null, null]);
  folders.pick = null;
  await expect(backupPlace(a.dir, false)).rejects.toThrow('application Polis');
});
