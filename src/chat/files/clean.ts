/**
 * What is taken out of a file before a model reads it, or before it leaves. Pure, unit-tested.
 * Read once from start to end, whatever is inside: a small hostile file must not hold the page.
 */

/**
 * Text as a person would see it: characters that show nothing, or that reverse what is shown, can hide an
 * instruction in a document. Line ends and page breaks stay.
 */
export const cleanText = (s: string): string => s
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0000}-\u{e01ef}]/gu, '')
  .replace(/\p{Cs}/gu, '')
  .split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{4,}/g, '\n\n\n').trim();

/** Long texts without pages are cut in numbered parts at line ends, so that they can be quoted and asked for. */
export const PART = 3000;
export function inParts(text: string, size = PART): string[] {
  const parts: string[] = [];
  let now = '';
  for (const line of text.split('\n')) {
    let rest = line;
    if (now && now.length + rest.length + 1 > size) {
      parts.push(now);
      now = '';
    }
    while (rest.length > size) {
      const at = rest.lastIndexOf(' ', size);
      const end = at > size / 2 ? at : size;
      parts.push(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
    now += (now ? '\n' : '') + rest;
  }
  if (now.trim() || !parts.length) parts.push(now);
  return parts.map((p) => p.trim()).filter(Boolean);
}

const latin1 = new TextDecoder('latin1');
/** Blocks of a photo that say who, where or when: Exif, XMP, and Photoshop's own (author, town). */
const PHOTO_NOTES: [number, string][] = [[0xe1, 'Exif\0'], [0xe1, 'http://ns.adobe.com/'], [0xed, 'Photoshop ']];
/** Far more than any real document of the size accepted. */
const MAX_STREAMS = 200_000;

/**
 * A PDF ready to leave as it is, or null when Polis cannot be sure of what it says beside its pages (where a
 * photo was taken, who wrote it): its pages then go as text and pictures. What is found is blanked in place,
 * which keeps every length, so the document still opens. The page then checks it with pdf.js (read.ts), which
 * also sees what is compressed.
 */
export function pdfToSend(original: Uint8Array): Uint8Array | null {
  const text = latin1.decode(original);
  // Locked, files inside, a photo in JPEG 2000: not looked into.
  if (/\/Encrypt\b|\/EmbeddedFiles?\b|\/JPXDecode\b/.test(text)) return null;
  // The description of each stream, just before it.
  let from = 0;
  for (let count = 0; ;) {
    const at = text.indexOf('stream', from);
    if (at < 0) break;
    if (text.startsWith('end', at - 3)) { from = at + 6; continue; }
    if (++count > MAX_STREAMS) return null;
    const said = text.slice(Math.max(from, at - 4000), at);
    from = at + 6;
    const filter = said.lastIndexOf('/Filter');
    if (filter < 0) continue;
    const how = said.slice(filter + 7, filter + 200).trimStart();
    // A photo compressed twice, a filter named elsewhere, a description of the document that cannot be read here.
    if (/^\[?\s*\d/.test(how) || (how[0] === '[' && how.slice(0, (how.indexOf(']') + 1) || undefined).lastIndexOf('/DCTDecode') > how.indexOf('/')) || said.includes('/Metadata') && /\/Type\s*\/Metadata/.test(said)) return null;
  }

  const b = original.slice();
  for (let i = 0; i < b.length - 10; i++) {
    if (b[i] !== 0xff || (b[i + 1] !== 0xe1 && b[i + 1] !== 0xed)) continue;
    if (PHOTO_NOTES.some(([m, name]) => b[i + 1] === m && [...name].every((c, k) => b[i + 4 + k] === c.charCodeAt(0)))) b.fill(0, i + 4, Math.min(b.length, i + 2 + ((b[i + 2] << 8) | b[i + 3])));
  }
  // The description in XMP, readable in the file.
  for (let at = 0; (at = text.indexOf('<x:xmpmeta', at)) >= 0;) {
    const end = text.indexOf('</x:xmpmeta>', at);
    if (end < 0) return null;
    b.fill(0x20, at, end + 12);
    at = end + 12;
  }
  // Author, title, program, dates: each table the document, or an earlier state of it, points to.
  const infos = new Set([...text.matchAll(/\/Info\s{0,20}(\d{1,10})\s{1,20}(\d{1,5})\s{1,20}R\b/g)].map((m) => `${Number(m[1])} ${Number(m[2])}`));
  if (infos.size > 50) return null;
  for (const name of infos) {
    let found = false;
    for (let at = 0; (at = text.indexOf(`${name} obj`, at)) >= 0; at++) {
      if (at && /\d/.test(text[at - 1])) continue;
      const end = text.indexOf('endobj', at);
      if (end < 0 || end - at > 100_000 || !blankStrings(b, at, end)) return null;
      found = true;
    }
    if (!found) return null; // inside a compressed part
  }
  // The same words in a table that nothing points to any more, or elsewhere. The title of a chapter stays.
  let told = 0;
  for (const m of text.matchAll(/\/(?:Author|Creator|Producer|Subject|Keywords|Company|Manager|Title)\s*(?=\(|<[^<])/g)) {
    const from = m.index + m[0].length;
    if (++told > 20_000) return null;
    if (m[0].startsWith('/Title')) {
      const [before, after] = [text.slice(Math.max(0, from - 4000), from), text.slice(from, from + 4000)];
      if (/\/Parent\b/.test(before.slice(before.lastIndexOf(' obj') + 1) + after.split('endobj', 1)[0])) continue;
    }
    if (!blankOne(b, from)) return null;
  }
  return /GPS(?:Latitude|Longitude|Position|Coordinates)/i.test(latin1.decode(b)) ? null : b;
}

/** The text that starts here. */
function blankOne(b: Uint8Array, from: number): boolean {
  let deep = 0;
  for (let i = from; i < Math.min(b.length, from + 5000); i++) {
    if (b[i] === 0x5c) i++;
    else if (b[from] === 0x3c ? b[i] === 0x3e : (b[i] === 0x28 && !++deep) || (b[i] === 0x29 && !--deep)) return !!b.fill(0x20, from + 1, i);
  }
  return false;
}
/** Names that carry a person, a program or a place, with a value that is not empty. */
const SAID = /\/(?:Author|Creator|Producer|Subject|Keywords|Company|Manager|LastModifiedBy|ContactInfo|Reason|Location)\s*(?!\(\s*\)|<\s*>)[(<\d/[]/;
/** A signature, the private notes of a program, a description in XMP that was left behind. */
const NEVER = /\/(?:Sig|DocTimeStamp|ByteRange|PieceInfo)(?![A-Za-z0-9])|<rdf:RDF|<(?:dc|pdf|xmp|photoshop):[A-Za-z]+/;
/** "/#41uthor" is "/Author". */
const plainNames = (s: string) => s.replace(/\/[^\s/()<>[\]{}%]*#[^\s/()<>[\]{}%]*/g, (n) => n.replace(/#([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
/** A title is that of a chapter when the object has a parent; else it is that of a document. */
const leaks = (object: string): boolean => SAID.test(object) || NEVER.test(object) || (/\/Title\s*(?!\(\s*\)|<\s*>)[(<\d]/.test(object) && !/\/Parent\b/.test(object));

/**
 * Does the copy still say who made it? Tables that nothing points to any more stay in a file that was saved
 * several times, and pdf.js does not show them. Every object is looked at, those of compressed parts too.
 * In doubt the answer is yes: the pages then go one by one.
 */
export async function stillSays(b: Uint8Array): Promise<boolean> {
  const text = latin1.decode(b);
  if (plainNames(text).split('endobj').some(leaks)) return true;
  let left = 60_000_000;
  for (const m of text.matchAll(/\/ObjStm\b/g)) {
    const from = text.lastIndexOf(' obj', m.index);
    const at = text.indexOf('stream', m.index);
    const said = text.slice(from, at);
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(said);
    const [count, first] = [/\/N\s+(\d+)/.exec(said), /\/First\s+(\d+)/.exec(said)];
    if (from < 0 || at < 0 || said.length > 4000 || !length || !count || !first || /\/DecodeParms|\/F\s/.test(said)) return true;
    const start = at + 6 + (text[at + 6] === '\r' ? 2 : 1);
    let body = b.subarray(start, start + Number(length[1]));
    if (/\/Filter/.test(said)) {
      if (!/\/Filter\s*(?:\/FlateDecode|\[\s*\/FlateDecode\s*\])/.test(said)) return true;
      const open = await unpack(body, left);
      if (!open) return true;
      body = open;
    }
    left -= body.length;
    const words = latin1.decode(body);
    const places = (words.slice(0, Number(first[1])).match(/\d+/g) ?? []).map(Number).filter((_, i) => i % 2).map((n) => n + Number(first[1]));
    if (places.length !== Number(count[1])) return true;
    if (places.some((p, i) => leaks(plainNames(words.slice(p, places[i + 1]))))) return true;
  }
  return false;
}
async function unpack(data: Uint8Array, max: number): Promise<Uint8Array | null> {
  const out: Uint8Array[] = [];
  let size = 0;
  try {
    const from = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    for (let r = await from.read(); !r.done; r = await from.read()) {
      if ((size += r.value.length) > max) { void from.cancel(); return null; }
      out.push(r.value);
    }
  } catch { return null; }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of out) { all.set(p, at); at += p.length; }
  return all;
}

/** "(…)" with its brackets inside, and "<…>": emptied, the marks left. False when a value is written elsewhere. */
function blankStrings(b: Uint8Array, from: number, to: number): boolean {
  let deep = 0;
  let start = 0;
  let outside = '';
  for (let i = from; i < to; i++) {
    const c = String.fromCharCode(b[i]);
    if (deep) {
      if (c === '\\') i++;
      else if (c === '(') deep++;
      else if (c === ')' && !--deep) b.fill(0x20, start, i);
    } else if (c === '(') [deep, start] = [1, i + 1];
    else if (c === '<' && b[i + 1] !== 0x3c && b[i - 1] !== 0x3c) {
      const end = b.indexOf(0x3e, i);
      if (end < 0 || end > to) return false;
      b.fill(0x20, i + 1, end);
      i = end;
    } else outside += c;
  }
  return !deep && !/\/\w+\s*\d+\s+\d+\s+R/.test(outside);
}
