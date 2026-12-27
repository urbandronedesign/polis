import { expect, it } from 'vitest';
import { readProjectFile } from '../project/file';
import { readScan, type SavedScan } from './saved';

const good: SavedScan = {
  file: { name: 'cour.ply', size: 1000, sha256: 'a'.repeat(64) }, source: 'Atelier', date: 'mars 2026',
  place: { up: '-y', foot: [0.5, 1, -2], at: [1, 2], z: 30, turn: 12, north: 0, east: 0, scale: 1.5 },
  crops: [{ id: 1, name: 'Parcelle', mode: 'remove', ring: [[0, 0], [10, 0], [10, 10]], low: null, high: 40, on: true }],
  visible: true, opacity: 0.8, level: 'auto', hideBlocks: true,
};
it('gives back what was saved', () => {
  expect(readScan(JSON.parse(JSON.stringify(good)))).toEqual(good);
});
it('keeps only known, possible values', () => {
  expect(readScan({ ...good, extra: 1, file: { ...good.file, path: 'C:/' } })).toEqual(good);
  expect(readScan({ ...good, place: { ...good.place, scale: 0 } })).toBeNull();
  expect(readScan({ ...good, file: { ...good.file, sha256: '<b>' } })).toBeNull();
  expect(readScan({ ...good, crops: [{ ...good.crops[0], ring: [[0, 0], [1e9, 0], [0, 1]] }] })!.crops).toEqual([]);
  expect(readScan({ ...good, crops: [{ ...good.crops[0], low: 50 }] })!.crops).toEqual([]);
  expect(readScan({ ...good, level: 'max', opacity: 7 })).toMatchObject({ level: 'auto', opacity: 1 });
  expect(readScan(null)).toBeNull();
});
it('travels in a project file, which opens without it when it is damaged', () => {
  const file = (scan: unknown) => readProjectFile(JSON.stringify({ format: 'polis', version: 1, savedAt: '', parcel: { id: '75111 AP 0015', at: [2.37, 48.86] }, drawing: null, brief: null, streetWidthM: null, scan }));
  expect(file(good).scan).toEqual(good);
  expect('scanLost' in file(good) || 'scanLost' in file(undefined)).toBe(false);
  expect(file({ ...good, file: null })).toMatchObject({ scanLost: 'all' });
  expect('scan' in file({ ...good, file: null })).toBe(false);
  expect(file({ ...good, crops: [{ mode: 'keep', ring: [] }] })).toMatchObject({ scanLost: 'crops', scan: { crops: [] } });
});
