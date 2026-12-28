/**
 * What of the files goes with a question, so that it fits in the model's memory and is not paid for twice.
 * Decided and written down before anything is sent; the rest is read later, page by page, by a tool
 * (tools.ts). Nothing is ever cut inside a page. Pure, unit-tested.
 */

import { ofUnit, pageText, sayPages, wrap, type Ability, type ChatFile, type PageRead, type Part } from './model';

/** With one question, all files together, whatever the model's memory: the rest is asked for when it is useful. */
export const MAX_TOKENS = 40_000;
/**
 * Claude counts squares of 28 pixels, 4,784 at most (1,568 for its older models): platform.claude.com, Vision,
 * "Resolution and token cost". The others count in their own ways, most of them about as much or less.
 */
export const pictureTokens = (f: Pick<ChatFile, 'shapes'>, page: number, a: Ability): number =>
  Math.min(4784, Math.ceil(edgeFor(a) / 28) * Math.ceil((edgeFor(a) * (f.shapes?.[page - 1] ?? 1)) / 28));
/** Claude reads a PDF page as its words and a picture, 1,568 tokens at most on every model (PDF support). */
const PDF_PAGE = 1568;
export const EDGE = 1568;
const DEEP_EDGE = 2000;
const MAX_PICTURES = 8;
const BYTES = { picture: 900_000 };

/** French prose on present tokenizers: rather too many than too few. */
export const tokensOf = (text: string): number => Math.ceil(text.length / 3);
export const edgeFor = (a: Ability): number => (a.pdf ? DEEP_EDGE : EDGE);

export interface Item {
  file: ChatFile;
  how: 'pdf' | 'pages' | 'image' | 'none';
  /** Pages whose words go, and pages that go as pictures. */
  text: number[];
  pictures: number[];
  tokens: number;
  /** For the person, before and after sending. */
  say: string;
  /** Something of it cannot be read by this model: a decision for the person. */
  blind: boolean;
}
export interface Plan {
  items: Item[];
  tokens: number;
  /** Some files need a model that sees, and nobody knows whether this one does. */
  askVision: boolean;
}

/** Tokens left for files, once the rules, the tools, the history and the answers have their place. */
export const roomFor = (a: Ability, used: number): number => Math.max(0, Math.min(MAX_TOKENS, Math.floor(a.context * 0.7) - used - Math.min(4000, a.context * 0.1)));

/** A plan or a sketch with a title and a few figures: its words say little without the picture. */
const drawn = (f: ChatFile, p: number) => f.type === 'pdf' && f.pages[p - 1].length < 300;
const scanned = (f: ChatFile): number[] => f.pages.flatMap((t, i) => (t ? [] : [i + 1]));
/** Everything of it, in tokens. */
function need(f: ChatFile, a: Ability): number {
  if (f.type === 'image') return a.vision === false ? 0 : pictureTokens(f, 1, a);
  const words = f.pages.reduce((n, _, i) => n + (f.pages[i] ? tokensOf(pageText(f, i + 1)) : 0), 0);
  return words + (a.vision === false || f.type !== 'pdf' ? 0 : f.pages.reduce((n, _, i) => n + (drawn(f, i + 1) ? pictureTokens(f, i + 1, a) : 0), 0));
}

export function planFiles(files: ChatFile[], a: Ability, used: number): Plan {
  let left = roomFor(a, used);
  let bytes = a.bytes;
  let pictures = MAX_PICTURES;
  const items = new Map<ChatFile, Item>();
  // The small ones first, whole; what is left is shared between the long ones.
  const order = [...files].sort((x, y) => need(x, a) - need(y, a));
  order.forEach((f, i) => {
    const share = Math.floor(left / (order.length - i));
    const item = one(f, a, share, bytes, pictures);
    items.set(f, item);
    left -= item.tokens;
    pictures -= item.pictures.length;
    bytes -= item.pictures.length * BYTES.picture + (item.how === 'pdf' ? Math.ceil(f.size / 3) * 4 : 0);
  });
  const list = files.map((f) => items.get(f)!);
  return { items: list, tokens: list.reduce((n, i) => n + i.tokens, 0), askVision: a.vision === undefined && files.some((f) => f.type === 'image' || (f.type === 'pdf' && scanned(f).length > 0)) };
}

function one(f: ChatFile, a: Ability, share: number, bytes: number, pictures: number): Item {
  const none = (say: string, blind = false): Item => ({ file: f, how: 'none', text: [], pictures: [], tokens: 0, say, blind });
  if (f.type === 'image') {
    if (a.vision === false) return none('non envoyée : ce modèle ne voit pas les images', true);
    if (share < pictureTokens(f, 1, a) || !pictures || bytes < BYTES.picture) return none('pas envoyée avec la question, faute de place : l’assistant peut la demander');
    return { file: f, how: 'image', text: [], pictures: [1], tokens: pictureTokens(f, 1, a), say: 'image envoyée', blind: false };
  }
  const all = f.pages.map((_, i) => i + 1);
  const total = all.length;
  const empty = scanned(f);
  const words = need(f, { ...a, vision: false });
  if (f.type === 'pdf' && a.pdf && f.whole && total <= 100 && words + total * PDF_PAGE <= share && Math.ceil(f.size / 3) * 4 <= bytes) {
    return { file: f, how: 'pdf', text: all, pictures: [], tokens: words + total * PDF_PAGE, say: total > 1 ? `document entier envoyé (${total} pages, texte et images)` : 'page envoyée (texte et image)', blind: false };
  }
  const text: number[] = [];
  const shown: number[] = [];
  let tokens = 0;
  let stopped = false;
  for (const p of all) {
    if (!f.pages[p - 1]) {
      if (f.type !== 'pdf' || a.vision === false) continue;
      if (tokens + pictureTokens(f, p, a) > share || shown.length >= pictures || (shown.length + 1) * BYTES.picture > bytes) { stopped = true; break; }
      shown.push(p);
      tokens += pictureTokens(f, p, a);
      continue;
    }
    const t = tokensOf(pageText(f, p));
    if (tokens + t > share) { stopped = true; break; }
    text.push(p);
    tokens += t;
    if (a.vision && drawn(f, p) && tokens + pictureTokens(f, p, a) <= share && shown.length < pictures && (shown.length + 1) * BYTES.picture <= bytes) {
      shown.push(p);
      tokens += pictureTokens(f, p, a);
    }
  }
  const blind = a.vision === false && empty.length > 0 && f.type === 'pdf';
  const unseen = blind ? (empty.length === total ? 'document scanné, sans texte : ce modèle ne voit pas les images' : `${sayPages(f, empty)} sans texte (scan ou dessin) : ce modèle ne les voit pas`) : '';
  if (!text.length && !shown.length) return blind && empty.length === total ? none(`rien n’est envoyé : ${unseen}`, true) : { ...none(['rien n’est envoyé avec la question, faute de place : l’assistant le lira par morceaux', unseen].filter(Boolean).join(' ; ')), blind };
  const sent = [...new Set([...text, ...shown])].sort((x, y) => x - y);
  const say = [
    !stopped && !blind ? (total > 1 ? `les ${total} ${ofUnit(f, true)} envoyées` : f.unit === 'page' ? 'page envoyée' : 'texte entier envoyé') : `${sayPages(f, sent)} sur ${total} ${sent.length > 1 ? 'envoyées' : 'envoyée'}`,
    f.type !== 'pdf' ? '' : !text.length ? 'en image' : !shown.length ? `en texte, sans ${total > 1 ? 'leurs images' : 'son image'}` : total === 1 ? 'en texte et en image' : `en texte, et en image pour ${sayPages(f, shown).replace(/^page/, 'la page').replace('la pages', 'les pages')}`,
  ].filter(Boolean).join(', ');
  return { file: f, how: 'pages', text, pictures: shown, tokens, blind, say: [say, stopped ? 'l’assistant peut lire la suite' : '', unseen].filter(Boolean).join(' ; ') };
}

/** The files as the model gets them, and what Polis then knows it has read. */
export async function partsOf(plan: Plan, a: Ability, key: string): Promise<{ parts: Part[]; reads: PageRead[]; note: string }> {
  const parts: Part[] = [];
  const reads: PageRead[] = [];
  const note: string[] = [];
  for (const { file: f, how, text, pictures, say } of plan.items) {
    note.push(`PJ${f.n} « ${f.name} » (${f.type === 'image' ? 'image' : `${f.pages.length} ${ofUnit(f, f.pages.length > 1)}`}) : ${say}`);
    const read = (page: number, seen: boolean) => reads.push({ n: f.n, page, words: f.pages[page - 1] ?? '', seen });
    if (how === 'pdf') {
      parts.push({ type: 'text', text: `PJ${f.n}, « ${f.name} », document entier :` }, { type: 'pdf', name: `PJ${f.n} · ${f.name}`, data: await f.whole!() });
      for (const p of text) read(p, true);
      continue;
    }
    if (text.length) parts.push({ type: 'text', text: wrap(key, f, sayPages(f, text), text.map((p) => pageText(f, p)).join('\n\n')) });
    for (const p of text) read(p, false);
    for (const p of pictures) {
      const { media, data } = await f.picture!(p, edgeFor(a));
      parts.push({ type: 'text', text: f.type === 'image' ? `PJ${f.n}, image « ${f.name} » :` : `PJ${f.n} p. ${p}, page de « ${f.name} » en image :` }, { type: 'image', media, data });
      read(p, true);
    }
  }
  return { parts, reads, note: note.join(' ; ') };
}
