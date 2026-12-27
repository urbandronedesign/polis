/**
 * What is remembered of a scan: which file, where it stands, what is cut away. Never the scan itself.
 * Read back from .polis files that may come from anyone: only known fields, each one checked.
 */

import { keep } from '../data/keep';
import type { Pt } from '../volume/frame';
import { MAX_CROPS, MAX_POINTS, wrong, type Crop } from './crops';
import { SCALE, UPS, type Place, type Up } from './place';

export type Level = 'auto' | 'leger' | 'moyen' | 'fin';
export const LEVELS: [Level, string][] = [['auto', 'Auto'], ['leger', 'Léger'], ['moyen', 'Moyen'], ['fin', 'Fin']];

export interface SavedScan {
  /** `sha256` of the file, or of meta.json when the SOG is in separate files. */
  file: { name: string; size: number; sha256: string };
  /** Typed by the person, printed under images. */
  source: string;
  date: string;
  place: Place;
  crops: Crop[];
  visible: boolean;
  opacity: number;
  level: Level;
  /** IGN blocks that the scan shows are left out of the view. */
  hideBlocks: boolean;
}

export const scanKey = (parcelId: string) => `polis.scan.${parcelId}`;

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, max) : '');
const point = (v: unknown, far: number): v is Pt => Array.isArray(v) && v.length === 2 && v.every((c) => num(c, -far, far));

function readPlace(v: unknown): Place | null {
  if (!obj(v) || !UPS.some(([u]) => u === v.up) || !point(v.at, 5000) || !Array.isArray(v.foot) || v.foot.length !== 3 || !v.foot.every((c) => num(c, -1e7, 1e7)) || !num(v.z, -500, 9000) || !num(v.scale, ...SCALE)) return null;
  if (![v.turn, v.north, v.east].every((a) => num(a, -360, 360))) return null;
  return { up: v.up as Up, foot: [v.foot[0], v.foot[1], v.foot[2]], at: [v.at[0], v.at[1]], z: v.z, turn: v.turn as number, north: v.north as number, east: v.east as number, scale: v.scale };
}

function readCrop(v: unknown, i: number): Crop | null {
  if (!obj(v) || (v.mode !== 'keep' && v.mode !== 'remove') || !Array.isArray(v.ring) || v.ring.length > MAX_POINTS || !v.ring.every((p) => point(p, 5000))) return null;
  const ring = (v.ring as Pt[]).map(([x, y]): Pt => [x, y]);
  const height = (h: unknown) => (num(h, -1000, 10_000) ? h : null);
  const [low, high] = [height(v.low), height(v.high)];
  if (wrong(ring) || (low !== null && high !== null && low >= high)) return null;
  return { id: i + 1, name: text(v.name, 60) || `Découpe ${i + 1}`, mode: v.mode, ring, low, high, on: v.on !== false };
}

/** Null when unusable: a scan is only something to look at, it must not keep the rest from opening. */
export function readScan(v: unknown): SavedScan | null {
  if (!obj(v) || !obj(v.file)) return null;
  const { name, size, sha256 } = v.file;
  const place = readPlace(v.place);
  if (!place || typeof name !== 'string' || !num(size, 1, 1e12) || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  return {
    file: { name: text(name, 200), size, sha256 }, source: text(v.source, 120), date: text(v.date, 40), place,
    crops: (Array.isArray(v.crops) ? v.crops.slice(0, MAX_CROPS) : []).flatMap((c, i) => readCrop(c, i) ?? []),
    visible: v.visible !== false, opacity: num(v.opacity, 0.1, 1) ? v.opacity : 1,
    level: LEVELS.some(([l]) => l === v.level) ? (v.level as Level) : 'auto', hideBlocks: v.hideBlocks === true,
  };
}

export function storedScan(parcelId: string, store: Pick<Storage, 'getItem'> = localStorage): SavedScan | null {
  try { return readScan(JSON.parse(store.getItem(scanKey(parcelId)) ?? 'null')); } catch { return null; }
}
/** Scans of this PC put aside when a project made without them was opened on their parcel, latest first. */
const asideKey = (parcelId: string) => `polis.scan-aside.${parcelId}`;
const MAX_ASIDE = 5;
export function storedAside(parcelId: string): SavedScan[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(asideKey(parcelId)) ?? '[]');
    return Array.isArray(list) ? list.slice(0, MAX_ASIDE).flatMap((s) => readScan(s) ?? []) : [];
  } catch { return []; }
}
export function storeAside(parcelId: string, list: SavedScan[]): boolean {
  if (list.length) return keep(asideKey(parcelId), JSON.stringify(list.slice(0, MAX_ASIDE)));
  localStorage.removeItem(asideKey(parcelId));
  return true;
}
/** False when it could not be kept: then it stays where it was. */
export function putAside(parcelId: string): boolean {
  const scan = storedScan(parcelId);
  if (scan && !storeAside(parcelId, [scan, ...storedAside(parcelId).filter((s) => JSON.stringify(s) !== JSON.stringify(scan))])) return false;
  return storeScan(parcelId, null);
}
export function storeScan(parcelId: string, scan: SavedScan | null): boolean {
  if (scan) return keep(scanKey(parcelId), JSON.stringify(scan));
  localStorage.removeItem(scanKey(parcelId));
  return true;
}
