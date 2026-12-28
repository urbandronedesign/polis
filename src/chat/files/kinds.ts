/**
 * What a file really is, from its first bytes: its name and the type the system gives are only hints.
 * Every limit is checked here, before anything is decoded. Pure, unit-tested.
 */

export type FileType = 'pdf' | 'image' | 'text' | 'docx';

export const LIMITS = {
  /** In one conversation. */
  files: 10,
  totalBytes: 150_000_000,
  bytes: { pdf: 60_000_000, image: 30_000_000, docx: 30_000_000, text: 5_000_000 } satisfies Record<FileType, number>,
  pages: 1000,
  /** Checked in the header: a small file can hold a picture that fills the memory. */
  pixels: 60_000_000,
  /** Characters read in one document. */
  chars: 6_000_000,
};
export const ACCEPT = '.pdf,.txt,.md,.csv,.json,.docx,.png,.jpg,.jpeg,.webp,.heic,.heif';
/** By its name only: what a folder's list shows. */
export const readable = (name: string): boolean => Object.hasOwn(EXT, extOf(name));
export const FORMATS = 'PDF, TXT, MD, CSV, JSON, Word (.docx), PNG, JPEG, WebP, et HEIC si ce navigateur sait le lire';

/** Said to the person, as is. */
export class Refused extends Error {}

const mo = (bytes: number) => `${Math.round(bytes / 1e6)} Mo`;
const EXT: Record<string, FileType> = { pdf: 'pdf', txt: 'text', md: 'text', csv: 'text', json: 'text', docx: 'docx', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', heic: 'image', heif: 'image' };
const INSTEAD: Record<string, string> = {
  doc: 'Ancien format Word : enregistrez-le en .docx ou en PDF.', odt: 'Enregistrez-le en .docx ou en PDF.', pages: 'Exportez-le en PDF.',
  xls: 'Enregistrez la feuille en CSV.', xlsx: 'Enregistrez la feuille en CSV.', ods: 'Enregistrez la feuille en CSV.', ppt: 'Exportez-le en PDF.', pptx: 'Exportez-le en PDF.',
  dwg: 'Exportez le plan en PDF.', dxf: 'Exportez le plan en PDF. Pour l’ajouter à la maquette, importez-le dans l’atelier volume.', svg: 'Exportez-le en PNG ou en PDF.', tif: 'Exportez-la en PNG ou en JPEG.', tiff: 'Exportez-la en PNG ou en JPEG.', gif: 'Exportez-la en PNG.',
  zip: 'Ouvrez l’archive et joignez les fichiers un par un.', html: 'Enregistrez la page en PDF.', htm: 'Enregistrez la page en PDF.', polis: 'Un projet Polis s’ouvre par « Ouvrir », pas dans l’assistant.',
  glb: 'Une maquette s’importe dans l’atelier volume.', obj: 'Une maquette s’importe dans l’atelier volume.', '3dm': 'Une maquette s’importe dans l’atelier volume.', ply: 'Un scan s’importe dans l’atelier volume.', sog: 'Un scan s’importe dans l’atelier volume.',
};

/** One line, the last part only, without the characters that disguise a name. */
export const plainName = (name: string): string => (name.split(/[\\/]/).pop() ?? '')
  .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}<>[\]«»"“”]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/\p{Cs}/gu, '') || 'sans nom';
export const extOf = (name: string): string => /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1].toLowerCase() ?? '';

/** Before reading a single byte: a name that is not accepted, an empty file, one too big. */
export function checkHead(name: string, size: number): void {
  const ext = extOf(name);
  if (!size) throw new Refused('Ce fichier est vide.');
  if (ext && !EXT[ext]) throw new Refused(`Format .${ext} non accepté. ${INSTEAD[ext] ?? `Formats acceptés : ${FORMATS}.`}`);
  const max = LIMITS.bytes[EXT[ext] ?? 'image'];
  if (size > max) throw new Refused(`Trop gros : ${mo(size)}, pour ${mo(max)} au plus.`);
}

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
export interface Found { type: FileType; media: string }

/** From the content. `name` only tells one kind of text from another, and what the person believed it was. */
export function sniff(name: string, b: Uint8Array): Found {
  const ext = extOf(name);
  const found = ((): Found | null => {
    if (ascii(b, 0, Math.min(1024, b.length)).includes('%PDF-')) return { type: 'pdf', media: 'application/pdf' };
    if (ascii(b, 0, 8) === '\x89PNG\r\n\x1a\n') return { type: 'image', media: 'image/png' };
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image', media: 'image/jpeg' };
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { type: 'image', media: 'image/webp' };
    if (ascii(b, 4, 8) === 'ftyp' && /hei[cxms]|hev[cxms]|mif1|msf1/.test(ascii(b, 8, 40))) return { type: 'image', media: 'image/heic' };
    if (ascii(b, 0, 4) === 'PK\x03\x04') return ext === 'docx' ? { type: 'docx', media: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } : null;
    if (EXT[ext] === 'text' && looksText(b)) return { type: 'text', media: { md: 'text/markdown', csv: 'text/csv', json: 'application/json' }[ext] ?? 'text/plain' };
    return null;
  })();
  // A picture named .jpg that is a PNG is harmless; a program named .pdf is not a document.
  if (!found) throw new Refused(ext ? `Son contenu n’est pas celui d’un fichier .${ext} : il est abîmé, ou mal nommé.` : `Contenu non reconnu. Formats acceptés : ${FORMATS}.`);
  if (ext && EXT[ext] !== found.type) throw new Refused(`Il est nommé .${ext}, mais son contenu est d’un autre type (${{ pdf: 'PDF', image: 'image', text: 'texte', docx: 'Word' }[found.type]}). Corrigez son nom si vous lui faites confiance.`);
  if (b.length > LIMITS.bytes[found.type]) throw new Refused(`Trop gros : ${mo(b.length)}, pour ${mo(LIMITS.bytes[found.type])} au plus.`);
  return found;
}

const isUtf16 = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff);
/** No zero byte, and next to no control character. */
function looksText(b: Uint8Array): boolean {
  if (isUtf16(b)) return true;
  const n = Math.min(b.length, 100_000);
  let odd = 0;
  for (let i = 0; i < n; i++) {
    if (b[i] === 0) return false;
    if (b[i] < 32 && b[i] !== 9 && b[i] !== 10 && b[i] !== 13 && b[i] !== 12) odd++;
  }
  return odd <= n / 1000;
}

/** UTF-8, UTF-16 with its mark, else the usual Windows one of older French files. */
export function decodeText(b: Uint8Array): string {
  if (isUtf16(b)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}

/** Width and height written in the file, before it is decoded. Null when they are not found. */
export function pictureSize(b: Uint8Array, media: string): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (media === 'image/png') return [v.getUint32(16), v.getUint32(20)];
    if (media === 'image/jpeg') {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m === 0xff) { i++; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
        i += 2 + (m === 0x01 || (m >= 0xd0 && m <= 0xd9) ? 0 : v.getUint16(i + 2));
      }
      return null;
    }
    if (media === 'image/webp') {
      const kind = ascii(b, 12, 16);
      if (kind === 'VP8X') return [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(26, true) >>> 8)];
      if (kind === 'VP8 ') return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
      if (kind === 'VP8L') { const n = v.getUint32(21, true); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
      return null;
    }
    if (media === 'image/heic') {
      let best: [number, number] | null = null;
      // "ispe" boxes: the picture, its tiles and its thumbnail. The largest is the picture.
      for (let i = 0; i < Math.min(b.length, 200_000) - 16; i++) {
        if (b[i] === 0x69 && b[i + 1] === 0x73 && b[i + 2] === 0x70 && b[i + 3] === 0x65) {
          const s: [number, number] = [v.getUint32(i + 8), v.getUint32(i + 12)];
          if (!best || s[0] * s[1] > best[0] * best[1]) best = s;
        }
      }
      return best;
    }
  } catch { /* cut short */ }
  return null;
}
export function checkPicture(b: Uint8Array, media: string): void {
  const s = pictureSize(b, media);
  if (!s || !s[0] || !s[1]) throw new Refused('Image abîmée : sa taille n’est pas lisible.');
  if (s[0] * s[1] > LIMITS.pixels || Math.max(...s) > 20_000) throw new Refused(`Image trop grande : ${s[0]} × ${s[1]} pixels, pour ${LIMITS.pixels / 1e6} millions au plus. Réduisez-la.`);
}
