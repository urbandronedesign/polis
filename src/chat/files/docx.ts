/**
 * The words of a .docx, without a library: a zip whose word/document.xml holds the text. Read as text only:
 * no macro, link, picture or outside reference is followed, and the XML is never given to a parser that would.
 */

import { LIMITS, Refused } from './kinds';

const bad = () => new Refused('Ce fichier Word est abîmé ou protégé. Enregistrez-le de nouveau, ou exportez-le en PDF.');
/** Far more than the longest course handout; a small zip can swell to gigabytes. */
const MAX_XML = 40_000_000;

async function inflate(data: Uint8Array, max: number): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await out.read();
    if (done) break;
    if ((size += value.length) > max) {
      void out.cancel().catch(() => {});
      throw new Refused('Ce fichier Word contient trop de texte. Joignez seulement la partie utile, en PDF.');
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’' };
const decode = (s: string) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{1,8}));/gi, (_, hex: string, dec: string, name: string) => {
  const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : 0;
  return name ? ENTITY[name] ?? '' : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

/** What Word keeps beside the text: the copy for older versions, the old place of moved words, what was deleted. */
const SKIP = new Set(['mc:Fallback', 'w:moveFrom', 'w:del']);

/** Paragraphs, tabs, line breaks and table cells; text that was deleted or hidden in Word is left out. Read once, tag after tag. */
export function wordsOf(xml: string): string {
  const out: string[] = [];
  let hidden = false;
  let run = '';
  let skip = '';
  let deep = 0;
  /** Ends a cell: its line breaks go. */
  const cell = () => {
    while (out.length && !out.at(-1)!.replace(/\n+$/, '')) out.pop();
    if (out.length) out.push(out.pop()!.replace(/\n+$/, ''));
    out.push(' | ');
  };
  for (let at = xml.indexOf('<'); at >= 0;) {
    const end = xml.indexOf('>', at);
    if (end < 0) break;
    const next = xml.indexOf('<', end);
    const close = xml[at + 1] === '/';
    const name = /^[\w:]{1,40}/.exec(xml.slice(at + 1 + Number(close), at + 42))?.[0] ?? '';
    const empty = xml[end - 1] === '/';
    if (skip) {
      if (name === skip && !empty) deep += close ? -1 : 1;
      if (!deep) skip = '';
    } else if (SKIP.has(name) && !close && !empty) [skip, deep] = [name, 1];
    else if (name === 'w:t' && !close && !empty) run += decode(xml.slice(end + 1, next < 0 ? undefined : next));
    else if (name === 'w:vanish') hidden = !/w:val="(?:0|false)"/.test(xml.slice(at, Math.min(end, at + 200)));
    else if (name === 'w:tab') run += '\t';
    else if (name === 'w:br' || name === 'w:cr') run += '\n';
    else if (name === 'w:r' && !empty) {
      if (close && !hidden && run) out.push(run); // what stands before a run opens is only layout
      run = '';
      hidden = false;
    } else if (name === 'w:p' && close) out.push('\n');
    else if (name === 'w:tc' && close) cell();
    else if (name === 'w:tr' && close) out.push('\n');
    at = next;
  }
  return out.join('');
}

/** Parts of the document that stand outside its body, read after it. */
const BESIDE: [RegExp, string][] = [[/^word\/header\d*\.xml$/, 'En-tête'], [/^word\/footer\d*\.xml$/, 'Pied de page'], [/^word\/footnotes\.xml$/, 'Notes de bas de page'], [/^word\/endnotes\.xml$/, 'Notes de fin']];

export async function docxText(b: Uint8Array): Promise<{ text: string; pictures: boolean; comments: boolean }> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66_000); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw bad();
  try {
    let at = v.getUint32(end + 16, true);
    const read = new Map<string, string>();
    let pictures = false;
    let comments = false;
    let left = MAX_XML;
    for (let k = v.getUint16(end + 10, true); k > 0; k--) {
      if (v.getUint32(at, true) !== 0x02014b50) throw bad();
      const [flags, method, size, nameLength] = [v.getUint16(at + 8, true), v.getUint16(at + 10, true), v.getUint32(at + 20, true), v.getUint16(at + 28, true)];
      const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nameLength));
      if (name.startsWith('word/media/')) pictures = true;
      if (name === 'word/comments.xml') comments = true;
      if (name === 'word/document.xml' || BESIDE.some(([re]) => re.test(name))) {
        if (flags & 1 || (method !== 0 && method !== 8) || read.has(name)) throw bad();
        const from = v.getUint32(at + 42, true);
        if (v.getUint32(from, true) !== 0x04034b50) throw bad();
        const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
        const data = b.subarray(start, start + size);
        const xml = method ? await inflate(data, left) : data;
        left -= xml.length;
        read.set(name, wordsOf(new TextDecoder().decode(xml)));
      }
      at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    const body = read.get('word/document.xml');
    if (body === undefined) throw bad();
    // Word keeps one header per kind of page, often the same: once is enough.
    const beside = BESIDE.map(([re, label]) => [label, [...new Set([...read].filter(([name]) => re.test(name)).map(([, t]) => t.trim()).filter(Boolean))].join('\n')]).filter(([, t]) => t);
    const text = body + beside.map(([label, t]) => `\n\n[${label}]\n${t}`).join('');
    if (text.length > LIMITS.chars) throw new Refused('Ce fichier Word contient trop de texte. Joignez seulement la partie utile, en PDF.');
    return { text, pictures, comments };
  } catch (e) {
    throw e instanceof Refused ? e : bad();
  }
}
