/** Reads one file of any kind into plain facts. Runs in the worker: a hostile file can waste its time, not the page's. */

import { checkPicture, decodeText, extOf, pictureSize, plainName, Refused, sniff } from '../chat/files/kinds';
import { docxText } from '../chat/files/docx';
import { readShot, sentBy, timeInName, type Shot } from './exif';
import { systemOf, readTable, type Table } from './table';
import { readGeoJson, readGpx, readKml, type Geo } from './track';
import { readSubtitles, type Said } from './words';
import type { SheetSpec } from './sheet/code';
import { findSheet, toGrey } from './sheet/find';
import { liftInk, straighten } from './sheet/ink';
import { PAGE } from './sheet/marks';

export interface Small { bytes: Uint8Array; w: number; h: number }
export interface SheetRead { spec: SheetSpec; marks: number; errorMm: number; ink: Small; page: Small; empty: boolean }
export type Opened =
  | { is: 'picture'; name: string; shot: Shot; named: { time: string; world: boolean } | null; sent: string | null; small: Small | null; /** Why the picture cannot be shown. */ why?: string; sheet: SheetRead | null }
  | { is: 'geo'; name: string; geo: Geo; said: string }
  | { is: 'table'; name: string; table: Table }
  | { is: 'words'; name: string; text: string; said: Said[] };

export const ACCEPT = '.jpg,.jpeg,.png,.webp,.heic,.heif,.gpx,.kml,.geojson,.json,.csv,.txt,.md,.srt,.vtt,.docx,.mp3,.m4a,.wav,.ogg,.opus,.webm,.aac,image/*,audio/*';
const TEXT_MAX = 20_000_000;
const INSTEAD: Record<string, string> = {
  xlsx: 'Dans le tableur : Fichier, Enregistrer sous, « CSV UTF-8 », puis déposez ce fichier CSV.', xls: 'Dans le tableur : Fichier, Enregistrer sous, « CSV », puis déposez ce fichier CSV.', ods: 'Dans le tableur : Fichier, Enregistrer sous, « CSV », puis déposez ce fichier CSV.',
  kmz: 'C’est un KML compressé : ouvrez-le comme une archive ZIP et déposez le fichier .kml qu’il contient, ou exportez en KML.', zip: 'Ouvrez l’archive et déposez les fichiers qu’elle contient.', pdf: 'Exportez la page en JPEG ou en PNG, puis déposez l’image.', svg: 'Un SVG peut contenir du code : exportez-le en PNG.',
  tif: 'Exportez l’image en JPEG.', tiff: 'Exportez l’image en JPEG.', gif: 'Exportez l’image en PNG.', dng: 'Photo brute : exportez-la en JPEG depuis l’application photo.', mov: 'Une vidéo n’est pas lue. Extrayez une image, ou le son.', mp4: 'Une vidéo n’est pas lue. Extrayez une image, ou le son (M4A).', doc: 'Enregistrez-le en .docx.', odt: 'Enregistrez-le en .docx ou en texte.', shp: 'Exportez cette couche en GeoJSON depuis QGIS.', gpkg: 'Exportez cette couche en GeoJSON depuis QGIS.', html: 'Enregistrez le texte en .txt.',
};
export const HEIC = 'Ce navigateur ne sait pas montrer le format HEIC. La position et l’heure ont été lues et sont gardées. Pour voir l’image : sur l’iPhone, Réglages, Appareil photo, Formats, « Le plus compatible » pour les prochaines ; pour celle-ci, exportez-la en JPEG (Photos, Fichier, Exporter), puis « Ajouter l’image » sur sa fiche.';

async function jpeg(c: OffscreenCanvas, type = 'image/jpeg'): Promise<Small> {
  const blob = await c.convertToBlob({ type, quality: 0.82 });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}
const canvasOf = (w: number, h: number) => { const c = new OffscreenCanvas(w, h); return { c, x: c.getContext('2d', { willReadFrequently: true })! }; };

/** Drawn again at the size of a screen: the copy holds pixels and nothing else, no place, no date, no camera. */
export const SIDE = 1600;
const SEARCH = 2800;

async function picture(name: string, b: Uint8Array, media: string): Promise<Opened> {
  // A broken header may still hold a place; the size must be known before decoding.
  const shot = readShot(b, media);
  const base = { is: 'picture' as const, name, shot, named: timeInName(name), sent: shot.has ? null : sentBy(name) };
  checkPicture(b, media);
  const [w0, h0] = pictureSize(b, media)!;
  let bitmap: ImageBitmap;
  try {
    const k = Math.min(1, SEARCH / Math.max(w0, h0));
    const blob = new Blob([b as BlobPart], { type: media });
    // One side only: a photo held upright is written lying down, and the browser turns it.
    bitmap = k < 1 ? await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: Math.round(Math.max(1, w0 * k)), resizeQuality: 'medium' }) : await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    if (media === 'image/heic') return { ...base, small: null, why: HEIC, sheet: null };
    throw new Refused('Image abîmée : elle ne s’ouvre pas. Copiez-la de nouveau depuis l’appareil.');
  }
  const [w, h] = [bitmap.width, bitmap.height];
  const { c, x } = canvasOf(w, h);
  x.drawImage(bitmap, 0, 0);
  bitmap.close();
  const px = x.getImageData(0, 0, w, h).data;
  const found = findSheet(toGrey(px, w, h));
  let sheet: SheetRead | null = null;
  if (found) {
    const { spec, toPicture } = found;
    const [pw, ph] = PAGE[spec.format];
    const put = async (p: { w: number; h: number; px: Uint8ClampedArray }, type?: string) => { const t = canvasOf(p.w, p.h); t.x.putImageData(new ImageData(p.px as ImageDataArray, p.w, p.h), 0, 0); return jpeg(t.c, type); };
    const ink = liftInk(straighten({ w, h, px }, toPicture, spec.map, Math.min(8, 1700 / Math.max(spec.map.w, spec.map.h))));
    sheet = { spec, marks: found.marks, errorMm: found.errorMm + 0.3, ink: await put(ink, 'image/png'), page: await put(straighten({ w, h, px }, toPicture, { x: 0, y: 0, w: pw, h: ph }, SIDE / Math.max(pw, ph))), empty: ink.share < 0.0004 };
  }
  const k = Math.min(1, SIDE / Math.max(w, h));
  const out = canvasOf(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  out.x.fillStyle = '#fff'; // a PNG may be see-through
  out.x.fillRect(0, 0, out.c.width, out.c.height);
  out.x.imageSmoothingQuality = 'high';
  out.x.drawImage(c, 0, 0, out.c.width, out.c.height);
  return { ...base, small: await jpeg(out.c), sheet };
}

/** Only the strokes of a drawing already kept here. */
export async function liftFile(b: Uint8Array): Promise<Opened> {
  const bitmap = await createImageBitmap(new Blob([b as BlobPart]));
  const { c, x } = canvasOf(bitmap.width, bitmap.height);
  x.drawImage(bitmap, 0, 0);
  const ink = liftInk({ w: c.width, h: c.height, px: x.getImageData(0, 0, c.width, c.height).data });
  x.putImageData(new ImageData(ink.px as ImageDataArray, ink.w, ink.h), 0, 0);
  return { is: 'picture', name: '', shot: readShot(b, ''), named: null, sent: null, small: ink.share < 0.0004 ? null : await jpeg(c, 'image/png'), sheet: null };
}

export async function openFile(rawName: string, b: Uint8Array): Promise<Opened> {
  const name = plainName(rawName);
  const ext = extOf(name);
  if (!b.length) throw new Refused('Ce fichier est vide.');
  if (INSTEAD[ext]) throw new Refused(`Format .${ext} non lu. ${INSTEAD[ext]}`);
  const kind = ((): string => {
    if (['gpx', 'kml', 'geojson', 'srt', 'vtt'].includes(ext)) return ext;
    if (ext === 'csv' || ext === 'json') return ext;
    return '';
  })();
  if (!kind) {
    const f = sniff(name, b);
    if (f.type === 'image') return picture(name, b, f.media);
    if (f.type === 'docx') { const d = await docxText(b); return { is: 'words', name, text: d.text.trim(), said: [] }; }
    if (f.type === 'pdf') throw new Refused(INSTEAD.pdf);
  }
  if (b.length > TEXT_MAX) throw new Refused(`Trop gros : ${Math.round(b.length / 1e6)} Mo, pour ${TEXT_MAX / 1e6} Mo au plus.`);
  const text = decodeText(b);
  if (/\u0000/.test(text.slice(0, 10_000))) throw new Refused(`Son contenu n’est pas celui d’un fichier .${ext} : il est abîmé, ou mal nommé.`);
  const some = (geo: Geo, said: string): Opened => {
    if (!geo.routes.length && !geo.spots.length) throw new Refused('Aucun lieu ni tracé lisible dans ce fichier.');
    return { is: 'geo', name, geo, said };
  };
  if (kind === 'gpx') return some(readGpx(text), 'degrés WGS84 (format GPX)');
  if (kind === 'kml') return some(readKml(text), 'degrés WGS84 (format KML)');
  if (kind === 'geojson' || kind === 'json') {
    let json: unknown;
    try { json = JSON.parse(text); } catch { throw new Refused('Ce GeoJSON est abîmé : il ne peut pas être lu.'); }
    const sample: [number, number][] = [];
    // Degrees by the standard; many French files are still in Lambert-93.
    readGeoJson(json, (p) => { if (sample.length < 200) sample.push(p); return null; });
    const system = systemOf(sample);
    if (!system) throw new Refused('Aucun lieu lisible : ce fichier n’est pas un GeoJSON en degrés (WGS84) ni en Lambert-93.');
    return some(readGeoJson(json, system.toPlace), system.said);
  }
  if (kind === 'csv') return { is: 'table', name, table: readTable(text) };
  if (kind === 'srt' || kind === 'vtt') {
    const said = readSubtitles(text);
    if (!said.length) throw new Refused('Aucun sous-titre lisible dans ce fichier.');
    return { is: 'words', name, text: said.map((s) => s.text).join('\n'), said };
  }
  return { is: 'words', name, text: text.trim(), said: [] };
}
