import { beforeEach, expect, it, vi } from 'vitest';
import type { ParcelDossier } from '../plu/fetch';
import { scanKey, storedAside, storedScan, type SavedScan } from '../splat/saved';
import { openProject } from './project';

const ID = '75111 AP 0015';
const scan = (name: string): SavedScan => ({
  file: { name, size: 5, sha256: 'a'.repeat(64) }, source: '', date: '', place: { up: 'z', foot: [0, 0, 0], at: [1, 2], z: 35, turn: 10, north: 0, east: 0, scale: 1 },
  crops: [], visible: true, opacity: 1, level: 'auto', hideBlocks: false,
});
const file = (more: object) => JSON.stringify({ format: 'polis', version: 1, savedAt: '', parcel: { id: ID, at: [2.37, 48.86] }, drawing: null, brief: null, streetWidthM: null, ...more });
const open = (more: object) => openProject(file(more), async () => ({ parcel: { id: ID } }) as ParcelDossier);
const said = vi.fn();
let full = false;

beforeEach(() => {
  const kept = new Map<string, string>();
  full = false;
  said.mockReset();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null, removeItem: (k: string) => { kept.delete(k); }, key: (i: number) => [...kept.keys()][i], get length() { return kept.size; },
    setItem: (k: string, v: string) => { if (full) throw new Error('full'); kept.set(k, v); },
  });
  vi.stubGlobal('alert', said);
  vi.stubGlobal('confirm', () => true);
});
const mine = (name = 'mine.sog') => localStorage.setItem(scanKey(ID), JSON.stringify(scan(name)));

it('a project without a scan sets the scan of this PC aside, says so, and keeps it', async () => {
  mine();
  await open({});
  expect(storedScan(ID)).toBeNull(); // what the next save writes
  expect(storedAside(ID)).toEqual([scan('mine.sog')]);
  expect(said.mock.calls[0][0]).toMatch(/mine\.sog.*mis de côté/);
  mine('second.sog');
  await open({});
  expect(storedAside(ID).map((s) => s.file.name)).toEqual(['second.sog', 'mine.sog']);
});
it('says nothing when there is nothing to say', async () => {
  await open({});
  await open({ scan: scan('theirs.sog') });
  expect(said).not.toHaveBeenCalled();
  expect(storedScan(ID)?.file.name).toBe('theirs.sog');
});
it('says that the scan of the file is damaged, and does not put this PC’s in its place', async () => {
  mine();
  await open({ scan: { ...scan('theirs.sog'), place: null } });
  expect(said.mock.calls[0][0]).toMatch(/abîmé[^]*mine\.sog.*mis de côté/);
  expect(storedScan(ID)).toBeNull();
});
it('leaves the scan where it is when there is no room to keep it aside', async () => {
  mine();
  full = true;
  await expect(open({})).rejects.toThrow(/mis de côté/);
  expect(storedScan(ID)?.file.name).toBe('mine.sog');
});
