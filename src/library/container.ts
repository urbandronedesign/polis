/**
 * The .polis file, second version. One text, two ways to carry it:
 *
 *   light       the JSON text alone. It names its files by their SHA-256 and does not hold them.
 *   with files  a zip: project.json, the same text, then assets/<sha256>.
 *
 * A project without files is still written as version 1, which older Polis open. With files it says version 2:
 * an older Polis then refuses it, rather than drop the models without a word. With a free shape (volume/shaped.ts), in either
 * variant, it says version 3, for the same reason; with proposals (studies/part.ts), version 4.
 *
 * Nothing in the zip is compressed, so nothing can swell when it is opened; and names inside are never used as paths.
 */

import { readPlacement, type Placement } from '../import/placement';
import { localDataOffset, parseCentralDirectory, parseEocd } from '../lib/zip';
import { BadFile, packed, readProjectFile, type ProjectFile } from '../project/file';
import { sha256 } from '../splat/sha256';
import { studiesPart } from '../studies/part';
import { variantsPart, type Variants } from '../volume/variants-part';
import { isHash, isObj, readAsset, type Asset } from './asset';

/** An imported model and where it stands on this project's site. */
export interface PlacedModel {
  sha256: string;
  kind: '3dm' | 'gltf' | 'obj';
  placement: Placement;
}

export interface Project {
  project: ProjectFile;
  models: PlacedModel[];
  /** What is known of each file the project uses, carried or not. */
  assets: Asset[];
}
export interface ReadProject extends Project {
  /** Models or files described in the text that could not be read: to be said to the person. */
  lost: number;
}
export interface OpenedProject extends ReadProject {
  /** The files that came along. */
  carried: Set<string>;
  /** Checked against its SHA-256. Rejects when it is damaged. */
  file(sha256: string): Promise<Blob>;
}

const MAX_TEXT = 2_000_000;
/** The same, in bytes, as sent to the library. */
export const MAX_BODY = 8_000_000;
/** Below 4 GB, the limit of a plain zip; and what a browser can still hold. */
export const MAX_FILE = 2_000_000_000;
export const MAX_ASSETS = 200;
const PART = 1_000_000;
const TEXT = 'project.json';
const FOLDER = 'assets/';

// --- the text -------------------------------------------------------------------

const shaped = ({ drawing, parts }: ProjectFile): boolean => !!drawing?.project.blocks.some((b) => b.shape)
  || !!parts?.some((p) => p.name === variantsPart.name && (p.data as Partial<Variants>).other?.some?.((b) => b?.shape));

export function writeProject({ project: own, models, assets }: Project): string {
  const project = own.drawing ? { ...own, drawing: packed(own.drawing) } : own;
  const { scanLost: _, shapesLost: ____, proposalsUnread: _____, partsAside: __, partsDropped: ___, ...known } = project;
  const files = models.length || assets.length;
  const studied = project.parts?.some((p) => p.name === studiesPart.name); // even when this Polis cannot read them
  const version = studied ? 4 : shaped(project) ? 3 : files ? 2 : 1;
  return JSON.stringify({ ...known, version, ...(files ? { models, assets } : {}) });
}

function readModel(v: unknown): PlacedModel | null {
  if (!isObj(v) || !isHash(v.sha256) || (v.kind !== '3dm' && v.kind !== 'gltf' && v.kind !== 'obj')) return null;
  const placement = readPlacement(v.placement);
  return placement && { sha256: v.sha256, kind: v.kind, placement };
}

/** Version 1 to 4. The text may come from anyone: the project is checked as it always was, by readProjectFile. */
export function readProject(text: string): ReadProject {
  let v: unknown;
  if (text.length <= MAX_TEXT) try { v = JSON.parse(text); } catch { /* said by readProjectFile */ }
  if (!isObj(v) || v.format !== 'polis' || (v.version !== 2 && v.version !== 3 && v.version !== 4)) return { project: readProjectFile(text), models: [], assets: [], lost: 0 };
  const { models, assets, ...rest } = v;
  let lost = 0;
  const list = <T>(from: unknown, read: (x: unknown) => T | null): T[] => {
    if (from === undefined) return [];
    if (!Array.isArray(from)) return lost++, [];
    if (from.length > MAX_ASSETS) throw new BadFile(`Ce projet annonce trop de fichiers (${MAX_ASSETS} au plus).`);
    return from.flatMap((x) => read(x) ?? (lost++, []));
  };
  const known = new Map(list(assets, readAsset).map((a) => [a.sha256, a]));
  return { project: readProjectFile(JSON.stringify({ ...rest, version: 1 })), models: list(models, readModel), assets: [...known.values()], lost };
}

/** The same text for the same work, whenever it was saved and in whatever order it was written. */
export function undated(text: string): string {
  const p = readProject(text);
  p.project.savedAt = '';
  return writeProject(p);
}

/** Every file the project needs, the scan included. */
export const neededBy = ({ project, models, assets }: Project): string[] =>
  [...new Set([...models.map((m) => m.sha256), ...assets.map((a) => a.sha256), ...(project.scan ? [project.scan.file.sha256] : [])])];

// --- the zip --------------------------------------------------------------------

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

/** From 0 to 1, while a big file is read. */
export type Progress = (done: number) => void;
/** Piece by piece: a scan does not fit in memory at once, and the page answers between two pieces. */
async function pieces(b: Blob, each: (part: Uint8Array) => void, progress?: Progress): Promise<void> {
  for (let at = 0; at < b.size; at += PART) {
    each(new Uint8Array(await b.slice(at, at + PART).arrayBuffer()));
    progress?.(Math.min(1, (at + PART) / b.size));
    await new Promise((next) => setTimeout(next)); // a file in memory is read without ever letting the page breathe
  }
}
async function crcOf(b: Blob): Promise<number> {
  let c = 0xffffffff;
  await pieces(b, (part) => { for (let i = 0; i < part.length; i++) c = TABLE[(c ^ part[i]) & 255] ^ (c >>> 8); });
  return (c ^ 0xffffffff) >>> 0;
}

const hashes = new WeakMap<Blob, Promise<string>>();
/** The browser does it when it can: it wants the whole file in memory, and an address on this computer (not the lab's). */
const WHOLE = 200_000_000;
async function hash(b: Blob, progress?: Progress): Promise<string> {
  if (globalThis.crypto?.subtle && b.size <= WHOLE) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map((v) => v.toString(16).padStart(2, '0')).join('');
  const h = sha256();
  await pieces(b, (part) => h.add(part), progress);
  return h.end();
}
/** The same Blob is read once. */
export function sha256Of(b: Blob, progress?: Progress): Promise<string> {
  let h = hashes.get(b);
  if (!h) hashes.set(b, (h = hash(b, progress)));
  return h;
}

/** The same fields, in the same order, before each file and in the list at the end. */
function header(end: boolean, name: string, size: number, crc: number, at: number): Uint8Array<ArrayBuffer> {
  const n = new TextEncoder().encode(name);
  const from = end ? 46 : 30;
  const out = new Uint8Array(from + n.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, end ? 0x02014b50 : 0x04034b50, true);
  if (end) v.setUint16(4, 20, true);
  const o = end ? 6 : 4;
  v.setUint16(o, 20, true);
  v.setUint16(o + 8, 0x21, true); // 1 January 1980: the same project gives the same bytes
  v.setUint32(o + 10, crc, true);
  v.setUint32(o + 14, size, true);
  v.setUint32(o + 18, size, true);
  v.setUint16(o + 22, n.length, true);
  if (end) v.setUint32(42, at, true);
  out.set(n, from);
  return out;
}

/** `files` by SHA-256. A file the project names and that is not given stays a reference. */
export async function packProject(p: Project, files: Map<string, Blob>): Promise<Blob> {
  const text = new Blob([writeProject(p)]);
  const inside: [string, Blob][] = [[TEXT, text]];
  for (const a of p.assets) {
    const f = files.get(a.sha256);
    if (f) inside.push([FOLDER + a.sha256, f]);
  }
  if (text.size > MAX_TEXT || inside.length > MAX_ASSETS + 1 || inside.reduce((s, [, b]) => s + b.size, 0) > MAX_FILE) throw new Error('Projet trop gros pour un seul fichier (2 Go et 200 fichiers au plus). Enregistrez-le sans ses fichiers, ou retirez un scan.');
  const parts: BlobPart[] = [];
  const list: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  for (const [name, b] of inside) {
    if (name !== TEXT && name !== FOLDER + (await sha256Of(b))) throw new Error('Un fichier du projet a changé depuis son import. Importez-le de nouveau.');
    const crc = await crcOf(b);
    const h = header(false, name, b.size, crc, 0);
    parts.push(h, b);
    list.push(header(true, name, b.size, crc, at));
    at += h.length + b.size;
  }
  const last = new DataView(new ArrayBuffer(22));
  last.setUint32(0, 0x06054b50, true);
  last.setUint16(8, list.length, true);
  last.setUint16(10, list.length, true);
  last.setUint32(12, list.reduce((s, e) => s + e.length, 0), true);
  last.setUint32(16, at, true);
  return new Blob([...parts, ...list, last.buffer], { type: 'application/x-polis' });
}

const damaged = (why: string) => new BadFile(`Fichier Polis abîmé (${why}).`);
const bytes = async (b: Blob, from: number, to: number) => new Uint8Array(await b.slice(from, to).arrayBuffer());

/** Any .polis file: version 1, light or with its files. */
export async function openPolis(file: Blob): Promise<OpenedProject> {
  const start = await bytes(file, 0, 4);
  if (start[0] !== 0x50 || start[1] !== 0x4b) {
    // Up to 4 bytes for a character.
    if (file.size > MAX_TEXT * 4) throw new BadFile('Ce fichier n’est pas un projet Polis.');
    return { ...readProject(await file.text()), carried: new Set(), file: () => Promise.reject(new Error('Ce projet ne contient pas ses fichiers.')) };
  }
  if (file.size > MAX_FILE + 1_000_000) throw new BadFile('Ce projet est trop gros (2 Go au plus).');

  const end = parseEocd(await bytes(file, Math.max(0, file.size - 65_557), file.size));
  if (!end) throw new BadFile('Ce projet est incomplet : copiez-le de nouveau.');
  if (end.needsZip64 || end.totalEntries > MAX_ASSETS + 1 || end.cdSize > 1_000_000 || end.cdOffset + end.cdSize > file.size) throw damaged('archive');
  const entries = parseCentralDirectory(await bytes(file, end.cdOffset, end.cdOffset + end.cdSize)).sort((a, b) => a.localHeaderOffset - b.localHeaderOffset);
  if (entries.length !== end.totalEntries) throw damaged('archive');

  const found = new Map<string, Blob>();
  let said = 0;
  for (const [i, e] of entries.entries()) {
    if (e.method !== 0) throw new BadFile('Ce projet a été recompressé par un autre programme. Demandez le fichier .polis d’origine.');
    const name = e.name === TEXT ? TEXT : e.name.startsWith(FOLDER) ? e.name.slice(FOLDER.length) : '';
    if ((name !== TEXT && !isHash(name)) || found.has(name)) throw damaged('contenu inattendu');
    const head = await bytes(file, e.localHeaderOffset, e.localHeaderOffset + 30);
    const from = localDataOffset(head, e.localHeaderOffset);
    // Each file ends before the next begins: the same bytes cannot be counted twice.
    if (head.length < 30 || new DataView(head.buffer).getUint32(0, true) !== 0x04034b50 || e.compSize !== e.uncompSize || from + e.compSize > (entries[i + 1]?.localHeaderOffset ?? end.cdOffset)) throw damaged('archive');
    if (name === TEXT) said = e.crc;
    found.set(name, file.slice(from, from + e.compSize));
  }
  const text = found.get(TEXT);
  if (!text || text.size > MAX_TEXT * 4) throw damaged('projet absent');
  // One wrong figure still reads as a project. The other files are checked by their SHA-256, when they are used.
  if ((await crcOf(text)) !== said) throw damaged('le projet ne correspond pas à son contrôle');
  found.delete(TEXT);
  const p = readProject(await text.text());
  // A file the project does not describe is left out.
  const carried = new Set(p.assets.filter((a) => found.get(a.sha256)?.size === a.size).map((a) => a.sha256));
  return {
    ...p, carried,
    async file(hash) {
      const a = p.assets.find((x) => x.sha256 === hash);
      if (!a || !carried.has(hash)) throw new Error('Ce fichier n’est pas dans le projet.');
      const b = found.get(hash)!;
      if ((await sha256Of(b)) !== hash) throw damaged(a.name);
      return b;
    },
  };
}
