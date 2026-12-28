/** From a file the person gives to a `ChatFile`. In the browser only: decoding needs it. */

import * as pdfjs from 'pdfjs-dist';
import openjpeg from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import jbig2 from 'pdfjs-dist/wasm/jbig2.wasm?url';
import qcms from 'pdfjs-dist/wasm/qcms_bg.wasm?url';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { pageItemsToText, type PdfTextItem } from '../../plu/pdfText';
import { cleanText, inParts, pdfToSend, stillSays } from './clean';
import { docxText } from './docx';
import { checkHead, checkPicture, decodeText, LIMITS, pictureSize, plainName, Refused, sniff } from './kinds';
import { sayPages, type ChatFile, type Picture } from './model';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Scans are often in JBIG2 or JPEG 2000: pdf.js asks for these programs by name, Vite serves them under another. */
const PROGRAMS: Record<string, string> = { 'openjpeg.wasm': openjpeg, 'jbig2.wasm': jbig2, 'qcms_bg.wasm': qcms };
class Programs {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = PROGRAMS[filename];
    if (!url) throw new Error(`absent : ${filename}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

export async function base64(b: Uint8Array | Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error!);
    r.readAsDataURL(b instanceof Blob ? b : new Blob([b as BlobPart]));
  });
  return url.slice(url.indexOf(',') + 1);
}
const hex = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');
/** crypto.subtle is only there on a secure address: not on a Polis shared in the lab. */
const print = (b: Uint8Array) => (crypto.subtle ? hex(b) : Promise.resolve(''));

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // a transparent sketch would turn black in JPEG
  g.fillRect(0, 0, c.width, c.height);
  return [c, g];
}
/** Always drawn again: what goes out holds pixels and nothing else (no place, no camera, no hidden words). */
async function picture(c: HTMLCanvasElement): Promise<Picture> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
  if (!blob) throw new Refused('Cette image n’a pas pu être préparée : mémoire insuffisante.');
  return { media: 'image/jpeg', data: await base64(blob), width: c.width, height: c.height };
}
const thumb = (c: HTMLCanvasElement): string => {
  const k = Math.min(1, 96 / Math.max(c.width, c.height));
  const [t, g] = canvas(c.width * k, c.height * k);
  g.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.8);
};

type Read = Pick<ChatFile, 'pages' | 'unit' | 'notes'> & Partial<ChatFile>;
type Say = (doing: string) => void;

async function readImage(b: Uint8Array, media: string): Promise<Read> {
  checkPicture(b, media);
  const open = () => createImageBitmap(new Blob([b as BlobPart], { type: media }), { imageOrientation: 'from-image' });
  const draw = async (edge: number) => {
    const map = await open();
    const k = Math.min(1, edge / Math.max(map.width, map.height));
    const [c, g] = canvas(map.width * k, map.height * k);
    g.imageSmoothingQuality = 'high';
    g.drawImage(map, 0, 0, c.width, c.height);
    map.close();
    return c;
  };
  let small: HTMLCanvasElement;
  const [w, h] = pictureSize(b, media)!;
  try {
    small = await draw(96);
  } catch {
    throw new Refused(media === 'image/heic' ? 'Ce navigateur ne sait pas lire les photos HEIC. Convertissez-la en JPEG (sur iPhone : Réglages, Appareil photo, Formats, « Le plus compatible »).' : 'Image abîmée : elle ne s’ouvre pas.');
  }
  return { pages: [''], unit: 'page', shapes: [Math.min(w, h) / Math.max(w, h)], notes: [], thumb: thumb(small), picture: async (_, edge) => picture(await draw(edge)) };
}

async function readPdf(b: Uint8Array, say: Say, signal: AbortSignal): Promise<Read> {
  const task = pdfjs.getDocument({ data: b.slice(), enableXfa: false, maxImageSize: LIMITS.pixels, BinaryDataFactory: Programs, useWorkerFetch: false, verbosity: 0 });
  signal.addEventListener('abort', () => void task.destroy(), { once: true });
  try {
    const doc = await task.promise;
    const total = doc.numPages;
    if (total > LIMITS.pages) throw new Refused(`${total} pages, pour ${LIMITS.pages} au plus. Joignez seulement les pages utiles.`);
    const pages: string[] = [];
    const shapes: number[] = [];
    let signed = false;
    let chars = 0;
    for (let i = 1; i <= total; i++) {
      signal.throwIfAborted();
      if (i % 5 === 1) say(`lecture ${i} / ${total}`);
      const page = await doc.getPage(i);
      const { width, height } = page.getViewport({ scale: 1 });
      shapes.push(Math.min(width, height) / Math.max(width, height));
      // Notes written on a page carry the name of who wrote them.
      signed ||= (await page.getAnnotations()).some((n: { titleObj?: { str?: string } }) => !!n.titleObj?.str);
      // Under a few letters, a page is a scan or a drawing: its title block is not its content.
      const text = cleanText(pageItemsToText((await page.getTextContent()).items as PdfTextItem[]));
      pages.push(text.replace(/\s/g, '').length < 12 ? '' : text);
      if ((chars += text.length) > LIMITS.chars) throw new Refused('Ce document contient trop de texte. Joignez seulement les pages utiles.');
      page.cleanup();
    }
    const draw = async (n: number, edge: number) => {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(6, edge / Math.max(size.width, size.height)) });
      const [c, g] = canvas(viewport.width, viewport.height);
      await page.render({ canvas: c, canvasContext: g, viewport }).promise;
      page.cleanup();
      return c;
    };
    const empty = pages.flatMap((t, i) => (t ? [] : [i + 1]));
    const free = !signed && (await saysNothing(pdfToSend(b), total, signal));
    return {
      pages, shapes, unit: 'page', thumb: await draw(1, 200).then(thumb, () => undefined),
      notes: !empty.length ? [] : [empty.length === total ? (total > 1 ? 'Document scanné : aucune page n’a de texte.' : 'Page scannée ou dessin : aucun texte.') : `Sans texte (scan ou dessin) : ${sayPages({ unit: 'page' }, empty)}.`],
      picture: async (n, edge) => picture(await draw(n, edge)),
      ...(free ? { whole: async () => base64(pdfToSend(b)!) } : {}),
      close: () => void task.destroy(),
    };
  } catch (e) {
    void task.destroy();
    if (e instanceof Refused || signal.aborted) throw e;
    if ((e as Error).name === 'PasswordException') throw new Refused('PDF protégé par un mot de passe : enregistrez une copie sans protection.');
    throw new Refused('PDF abîmé : il ne s’ouvre pas.');
  }
}

/** The cleaned copy opens, has all its pages, and tells pdf.js nothing about who made it: compressed parts are read too. */
async function saysNothing(b: Uint8Array | null, pages: number, signal: AbortSignal): Promise<boolean> {
  if (!b || (await stillSays(b))) return false;
  const task = pdfjs.getDocument({ data: b, enableXfa: false, maxImageSize: LIMITS.pixels, BinaryDataFactory: Programs, useWorkerFetch: false, verbosity: 0 });
  signal.addEventListener('abort', () => void task.destroy(), { once: true });
  try {
    const doc = await task.promise;
    const { info, metadata } = await doc.getMetadata();
    const said = info as Record<string, unknown>;
    return doc.numPages === pages && !['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate', 'Custom'].some((k) => (typeof said[k] === 'string' ? said[k].trim() : said[k])) && ![...(metadata ?? [])].length;
  } catch {
    return false;
  } finally {
    void task.destroy();
  }
}

/** Read whole, or refused with a reason for the person (`Refused`). Nothing leaves this computer here. */
export async function readFile(file: File, n: number, say: Say, signal: AbortSignal): Promise<ChatFile> {
  const name = plainName(file.name);
  checkHead(name, file.size);
  const b = new Uint8Array(await file.arrayBuffer().catch(() => { throw new Refused('Illisible : dossier, ou fichier déplacé entre-temps.'); }));
  signal.throwIfAborted();
  const { type, media } = sniff(name, b);
  let r: Read;
  if (type === 'pdf') r = await readPdf(b, say, signal);
  else if (type === 'image') r = await readImage(b, media);
  else {
    const doc = type === 'docx' ? await docxText(b) : { text: decodeText(b), pictures: false, comments: false };
    const text = cleanText(doc.text);
    if (!text) throw new Refused(doc.pictures ? 'Ce fichier Word ne contient que des images : exportez-le en PDF.' : 'Aucun texte dans ce fichier.');
    r = { pages: inParts(text), unit: 'partie', notes: [doc.pictures && 'Les images de ce fichier Word ne sont pas lues : exportez-le en PDF pour les joindre.', doc.comments && 'Les commentaires de ce fichier Word ne sont pas lus.'].filter((x): x is string => !!x) };
  }
  signal.throwIfAborted();
  return { n, name, size: file.size, type, media, sha256: await print(b), blob: new Blob([b as BlobPart], { type: media }), ...r };
}

/** To learn whether a model sees: four figures drawn, nothing of the person's. */
export async function testPicture(): Promise<{ picture: Picture; answer: string }> {
  const answer = String(1000 + Math.floor(Math.random() * 9000));
  const [c, g] = canvas(320, 160);
  g.fillStyle = '#000';
  g.font = 'bold 96px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(answer, 160, 84);
  return { picture: await picture(c), answer };
}
