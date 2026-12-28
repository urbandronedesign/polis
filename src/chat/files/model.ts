/**
 * A file joined to the conversation, once read. It lives in the memory of this page, with the conversation:
 * nothing is written on the disk, and the .polis file has no place for it (src/project/file.ts). `sha256`,
 * `name`, `size` and `blob` are what the library (src/library/asset.ts) needs, the day it takes them.
 */

import type { FileType } from './kinds';

/** A picture made again by Polis from the pixels alone: no place, date or camera left in it. */
export interface Picture { media: 'image/jpeg' | 'image/png'; data: string; width: number; height: number }

export interface ChatFile {
  /** « PJ2 »: its number in the conversation, never given again. */
  n: number;
  name: string;
  size: number;
  type: FileType;
  media: string;
  sha256: string;
  /** The words of each page, or of each part when the document has no pages. Empty string: nothing to read. */
  pages: string[];
  unit: 'page' | 'partie';
  /** Shorter side over longer side of each page or picture: what a picture of it costs. */
  shapes?: number[];
  /** What the person should know: « pages 3 et 4 sans texte »… */
  notes: string[];
  /** The file as it was given: shown in this page only. */
  blob: Blob;
  thumb?: string;
  /** Images: the picture. PDF: that page, drawn. `edge`: the longest side, in pixels. */
  picture?(page: number, edge: number): Promise<Picture>;
  /** PDF: the document as it can leave, in base64. Absent when it may only leave page by page (clean.ts). */
  whole?(): Promise<string>;
  /** Taken out of the conversation by the person: not read again. */
  gone?: boolean;
  /** Frees what reading it holds. */
  close?(): void;
}

/** What goes into a message beside its words. */
export type Part =
  | { type: 'text'; text: string }
  | { type: 'image'; media: string; data: string }
  | { type: 'pdf'; name: string; data: string };

/** A page the model was given. `words`: what Polis can check; `seen`: it was also shown as a picture. */
export interface PageRead { n: number; page: number; words: string; seen: boolean }

/** What a model can take. */
export interface Ability {
  /** Tokens. `sure` is false when its server does not say, and a prudent size is taken. */
  context: number;
  sure: boolean;
  /** Undefined: not known, to be tried. */
  vision: boolean | undefined;
  /** PDF documents as such (Claude). */
  pdf: boolean;
  /** Bytes of files in one request, once in base64. */
  bytes: number;
}

export const ofUnit = (f: Pick<ChatFile, 'unit'>, many = false) => (f.unit === 'page' ? (many ? 'pages' : 'page') : many ? 'parties' : 'partie');

/** [1,2,3,7] → « 1 à 3, 7 ». */
export function ranges(pages: number[]): string {
  const out: string[] = [];
  const all = [...pages].sort((a, b) => a - b);
  for (let i = 0; i < all.length; i++) {
    const from = all[i];
    while (all[i + 1] === all[i] + 1) i++;
    out.push(all[i] === from ? `${from}` : all[i] === from + 1 ? `${from}, ${all[i]}` : `${from} à ${all[i]}`);
  }
  return out.join(', ');
}
export const sayPages = (f: Pick<ChatFile, 'unit'>, pages: number[]) => `${ofUnit(f, pages.length > 1)} ${ranges(pages)}`;

/** Between marks that a document cannot write itself: `key` is drawn for each conversation. */
export const wrap = (key: string, f: Pick<ChatFile, 'n' | 'name'>, what: string, body: string): string =>
  `<piece_jointe_${key} numero="PJ${f.n}" fichier="${f.name.replace(/["&]/g, ' ')}" contenu="${what}">\n${body}\n</piece_jointe_${key}>`;
export const pageText = (f: ChatFile, p: number): string => `[PJ${f.n} p. ${p}]\n${f.pages[p - 1] || '(aucun texte lisible : page scannée ou dessin)'}`;
