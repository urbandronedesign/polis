/** Pictures of the document: read, made smaller, stripped of what a camera writes in them (place, date), kept beside the project. */

import { keep } from '../data/keep';
import { getFile, putFile } from '../import/store';
import { sha256Of } from '../library/container';
import { workKey } from '../project/pointer';
import { blankDocument, documentPart, MAX_LOGO, MAX_PICTURES, readDocument, type Picture, type SavedDocument } from './saved';

const LONGEST = 2600;
const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image illisible'))), type, q));

async function drawn(file: Blob, longest: number): Promise<HTMLCanvasElement> {
  if (!/^image\/(?:png|jpeg|webp)$/.test(file.type)) throw new Error('choisissez une image PNG, JPEG ou WebP');
  if (file.size > 60_000_000) throw new Error('image de plus de 60 Mo');
  const img = await createImageBitmap(file).catch(() => { throw new Error('image illisible'); });
  const k = Math.min(1, longest / Math.max(img.width, img.height));
  const c = canvasOf(img.width * k, img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c;
}
/** On white: a JPEG has no transparency. */
function onWhite(c: HTMLCanvasElement): HTMLCanvasElement {
  const out = canvasOf(c.width, c.height);
  const g = out.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(c, 0, 0);
  return out;
}

/** The school's logo, small enough to be saved with the settings. */
export async function readLogo(file: Blob): Promise<string> {
  for (const longest of [900, 600, 400, 240]) {
    const url = (await drawn(file, longest)).toDataURL('image/png');
    if (url.length <= MAX_LOGO) return url;
  }
  return onWhite(await drawn(file, 500)).toDataURL('image/jpeg', 0.8);
}

export function loadDocument(parcelId: string): SavedDocument {
  try { return readDocument(JSON.parse(localStorage.getItem(documentPart.slot(parcelId)) ?? 'null')) ?? blankDocument(); } catch { return blankDocument(); }
}
export const saveDocument = (parcelId: string, d: SavedDocument): boolean => keep(documentPart.slot(parcelId), JSON.stringify(d));

export async function readPicture(parcelId: string, file: Blob, about: { name: string; title: string; caption?: string; source?: string }): Promise<Picture> {
  const c = await drawn(file, LONGEST);
  // Drawings stay sharp in PNG; a photo in PNG would weigh ten times more.
  let blob = file.type === 'image/png' ? await blobOf(c, 'image/png') : null;
  if (!blob || blob.size > 5_000_000) blob = await blobOf(onWhite(c), 'image/jpeg', 0.88);
  const sha256 = await sha256Of(blob);
  await putFile(parcelId, sha256, new Uint8Array(await blob.arrayBuffer()));
  const name = about.name.replace(/\.\w+$/, '').slice(0, 180) || 'Image';
  return { file: { name: `${name}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, kind: 'image', source: about.source ?? '', licence: '', author: '', date: '', frame: null, sha256, size: blob.size }, title: about.title, caption: about.caption ?? '' };
}
export async function pictureBlob(parcelId: string, sha256: string): Promise<Blob | null> {
  const bytes = await getFile(parcelId, sha256).catch(() => undefined);
  return bytes ? new Blob([new Uint8Array(bytes)], { type: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg' }) : null;
}

/** Tells a document window that is open to read again. */
export const CHANGED = 'polis:document';
/**
 * For the workshop and the analyses: puts one of Polis's own images in the document of this parcel. Never an image of
 * the « Vue réaliste » (Google's terms). `caption` says what is measured, modelled or calculated in it.
 */
export async function addToDocument(parcelId: string, image: Blob, about: { title: string; caption: string; source: string }): Promise<void> {
  const full = () => new Error(`le dossier contient déjà ${MAX_PICTURES} images`);
  if (loadDocument(parcelId).pictures.length >= MAX_PICTURES) throw full();
  const whose = workKey(parcelId);
  const p = await readPicture(parcelId, image, { ...about, name: about.title });
  // Read again: the document, or the project, may have changed meanwhile.
  if (workKey(parcelId) !== whose) throw new Error('le projet a changé pendant ce temps : recommencez');
  const d = loadDocument(parcelId);
  if (d.pictures.length >= MAX_PICTURES) throw full();
  if (!d.pictures.some((x) => x.file.sha256 === p.file.sha256)) d.pictures.push(p);
  if (!saveDocument(parcelId, d)) throw new Error('la mémoire de ce navigateur est pleine');
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: parcelId }));
}
