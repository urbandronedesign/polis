/**
 * What the library knows of a file: a model, a scan, a picture, a document. The file itself is named by its
 * SHA-256, so the same file is kept once and cannot change unseen. Pure: used by the page and by the server.
 *
 * A règlement is never an asset: the reader trusts only the copy the server itself took from the GPU.
 */

export const KINDS = ['model', 'scan', 'image', 'document'] as const;
export type Kind = (typeof KINDS)[number];

/** How the coordinates inside the file are to be read. Where it stands on a site belongs to each project. */
export interface Frame {
  /** Lambert-93; the axes of Polis's DXF export; or the file's own. */
  crs: 'EPSG:2154' | 'polis' | 'local';
  /** Metres for one unit of the file. */
  unit: number;
  up: 'y' | 'z';
}

export interface AssetInfo {
  name: string;
  kind: Kind;
  /** Where it comes from, its licence, who made it, when: typed by a person. Empty when not given. */
  source: string;
  licence: string;
  author: string;
  date: string;
  /** Null: not determined. */
  frame: Frame | null;
}
export interface Asset extends AssetInfo {
  sha256: string;
  size: number;
}

export const isHash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** One line, without the characters that disguise a name, nor half a character left by the cut. */
export const line = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max).replace(/\p{Cs}/gu, '') : '');

function readFrame(v: unknown): Frame | null {
  if (!isObj(v) || (v.crs !== 'EPSG:2154' && v.crs !== 'polis' && v.crs !== 'local') || (v.up !== 'y' && v.up !== 'z')) return null;
  return typeof v.unit === 'number' && v.unit >= 1e-7 && v.unit <= 1e4 ? { crs: v.crs, unit: v.unit, up: v.up } : null;
}

/** From a file or a page: known fields only. Null without a name or a known kind. */
export function readInfo(v: unknown): AssetInfo | null {
  if (!isObj(v) || !KINDS.includes(v.kind as Kind)) return null;
  // The last part only: a name is shown and offered for downloads, it is never a path.
  const name = line(typeof v.name === 'string' ? v.name.split(/[\\/]/).pop() : '', 200);
  if (!name) return null;
  return { name, kind: v.kind as Kind, source: line(v.source, 200), licence: line(v.licence, 120), author: line(v.author, 120), date: line(v.date, 40), frame: readFrame(v.frame) };
}

export function readAsset(v: unknown): Asset | null {
  const info = readInfo(v);
  const { sha256, size } = (v ?? {}) as Partial<Asset>;
  return info && isHash(sha256) && Number.isSafeInteger(size) && size! > 0 ? { ...info, sha256, size: size! } : null;
}
