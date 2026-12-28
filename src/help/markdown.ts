/**
 * The Markdown of the guide (design/pages/guide.md) and nothing else, built as DOM nodes: never innerHTML.
 * Also the search in it. Reading is pure; only `render` needs a document.
 */

import { el } from '../ui/dom';

export type Span =
  | { t: 'text' | 'code'; text: string }
  | { t: 'strong'; spans: Span[] }
  | { t: 'link'; href: string; spans: Span[] };

export type Block =
  | { kind: 'h2' | 'h3'; id: string; text: string }
  | { kind: 'p' | 'note'; text: string }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

export interface Doc { title: string; blocks: Block[] }

/** Only https: and a place in the guide. */
export const safeHref = (href: string): boolean => /^https:\/\/\S+$/i.test(href) || /^#[a-z0-9-]+$/.test(href);

const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|\[((?:`[^`]*`|[^\]])+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;

export function inline(text: string): Span[] {
  const out: Span[] = [];
  const plain = (t: string) => { if (t) out.push({ t: 'text', text: t }); };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ t: 'code', text: m[1] });
    else if (m[2] !== undefined) out.push({ t: 'strong', spans: inline(m[2]) });
    else if (safeHref(m[4])) out.push({ t: 'link', href: m[4], spans: inline(m[3]) });
    else out.push(...inline(m[3])); // another kind of address: its words stay, the link does not
  }
  plain(text.slice(at));
  return out;
}

const flat = (spans: Span[]): string => spans.map((s) => ('spans' in s ? flat(s.spans) : s.text)).join('');
/** The words as they are read. */
export const plainText = (text: string): string => flat(inline(text));

const HEADING = /^(#{2,3})\s+(.*?)\s*\{#([a-z0-9-]+)\}\s*$/;
const ITEM = /^(-|\d+\.)\s+(.*)$/;
const startsBlock = (line: string) => /^(#|>|\|)/.test(line) || ITEM.test(line);

/** The cells of a table row; a `|` inside code, or written `\|`, stays in its cell. */
export function cells(line: string): string[] {
  const parts = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').match(/(?:`[^`]*`|\\\||[^|])*(?:\||$)/g) ?? [];
  if (parts.at(-1) === '') parts.pop();
  return parts.map((c) => c.replace(/(?<!\\)\|$/, '').replace(/\\\|/g, '|').trim());
}
const isRule = (line: string) => /^\|?[\s:|-]*-[\s:|-]*$/.test(line);

export function parse(md: string): Doc {
  const lines = md.replace(/^﻿/, '').split(/\r?\n/);
  let title = '';
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const heading = HEADING.exec(line);
    if (!line.trim()) i++;
    else if (heading) {
      blocks.push({ kind: heading[1] === '##' ? 'h2' : 'h3', id: heading[3], text: heading[2] });
      i++;
    } else if (!title && /^#\s/.test(line)) {
      title = line.slice(1).trim();
      i++;
    } else if (line.startsWith('>')) {
      const said: string[] = [];
      while (lines[i]?.startsWith('>')) said.push(lines[i++].slice(1).trim());
      // An empty `>` line starts another note.
      for (const text of said.join('\n').split(/\n{2,}/)) if (text.trim()) blocks.push({ kind: 'note', text: text.trim().replace(/\n/g, ' ') });
    } else if (line.startsWith('|') && isRule(lines[i + 1] ?? '')) {
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; lines[i]?.startsWith('|'); i++) rows.push(cells(lines[i]));
      blocks.push({ kind: 'table', head, rows });
    } else if (ITEM.test(line)) {
      const kind = line.startsWith('-') ? 'ul' : 'ol';
      const items: string[] = [];
      for (; i < lines.length; i++) {
        const item = ITEM.exec(lines[i]);
        if (item && (item[1] === '-') === (kind === 'ul')) items.push(item[2].trim());
        else if (/^\s+\S/.test(lines[i])) items[items.length - 1] += ` ${lines[i].trim()}`; // the item goes on
        else if (!lines[i].trim() && ITEM.test(lines[i + 1] ?? '') && lines[i + 1].startsWith('-') === (kind === 'ul')) continue;
        else break;
      }
      blocks.push({ kind, items });
    } else {
      const said = [line.trim()];
      for (i++; lines[i]?.trim() && !startsBlock(lines[i]); i++) said.push(lines[i].trim());
      blocks.push({ kind: 'p', text: said.join(' ') });
    }
  }
  return { title, blocks };
}

/** Every piece of running text of a block. */
export const textsOf = (b: Block): string[] =>
  'items' in b ? b.items : 'rows' in b ? [b.head, ...b.rows].flat() : [b.text];

/** What a chapter writes outside the Markdown above, line by line. */
export function problems(md: string): string[] {
  const out: string[] = [];
  const lines = md.replace(/^﻿/, '').split(/\r?\n/);
  if (!/^# \S/.test(lines[0] ?? '')) out.push('line 1: no « # Title »');
  let columns = 0;
  lines.forEach((line, i) => {
    const say = (what: string) => out.push(`line ${i + 1}: ${what}`);
    if (/^\s*(```|~~~)/.test(line)) say('code block');
    if (/^\s+([-*+]|\d+\.)\s/.test(line)) say('nested list');
    if (/^[*+]\s/.test(line)) say('list marker other than -');
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) say('rule');
    if (line.startsWith('#') && !HEADING.test(line) && !(i === 0 && /^# /.test(line))) say('heading without {#id}, or of another level');
    if (line.startsWith('|')) {
      if (!columns) {
        columns = cells(line).length;
        if (!isRule(lines[i + 1] ?? '')) say('table without a header row');
      } else if (cells(line).length !== columns) say('table row with a missing or extra cell');
    } else columns = 0;
    const words = line.replace(/`[^`]*`/g, 'x');
    if (words.includes('`')) say('unclosed `');
    if (/<\/?[a-z!][^>]*>/i.test(words)) say('HTML');
    if (words.includes('![')) say('image');
    for (const m of words.matchAll(INLINE)) if (m[4] !== undefined && !safeHref(m[4])) say(`link that is neither https nor #id: ${m[4]}`);
    const bare = words.replace(/\]\([^)]*\)/g, ']').replace(/\*\*.+?\*\*/g, 'x');
    if (bare.includes('**')) say('unclosed ** (keep it on one line)');
    if (/(^|[\s(])\*[^\s*][^*]*\*|(^|[\s(])_[^\s_][^_]*_(?=$|[\s).,;])/.test(bare)) say('italic');
  });
  return out;
}

/** French signs stay on the line of their word. For the screen only: the search reads ordinary spaces. */
export const bound = (text: string): string => text.replace(/« /g, '«\u00a0').replace(/ (?=[»:;?!%€])/g, '\u00a0').replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u00a0');

function nodes(spans: Span[]): (Node | string)[] {
  return spans.map((s) => {
    if ('text' in s) return s.t === 'code' ? el('code', {}, s.text) : bound(s.text);
    if (!('href' in s)) return el('strong', {}, ...nodes(s.spans));
    const out = s.href.startsWith('#') ? {} : { target: '_blank', rel: 'noopener noreferrer' };
    return el('a', { href: s.href, ...out }, ...nodes(s.spans));
  });
}
const rich = (text: string) => nodes(inline(text));

/** The id in the page of the heading `id`: the app has ids of its own (« rules-list »). */
export const domId = (id: string): string => `gd-${id}`;

export function render(blocks: Block[]): HTMLElement[] {
  return blocks.map((b) => {
    switch (b.kind) {
      case 'h2':
      case 'h3': return el(b.kind, { id: domId(b.id), 'data-id': b.id, tabindex: '-1' }, ...rich(b.text));
      case 'p': return el('p', {}, ...rich(b.text));
      case 'note': return el('blockquote', {}, ...rich(b.text));
      case 'ul':
      case 'ol': return el(b.kind, {}, ...b.items.map((t) => el('li', {}, ...rich(t))));
      case 'table': return el('div', { class: 'gd-table', tabindex: '0' }, el('table', {},
        el('thead', {}, el('tr', {}, ...b.head.map((c) => el('th', { scope: 'col' }, ...rich(c))))),
        el('tbody', {}, ...b.rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, ...rich(c))))))));
    }
  });
}

// --- search ----------------------------------------------------------------

/** Lower case, without accents; `at[i]` is where the i-th letter comes from. */
function folded(text: string): { s: string; at: number[] } {
  let s = '';
  const at: number[] = [];
  let i = 0;
  for (const c of text) {
    const f = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace('œ', 'oe').replace('æ', 'ae').replace('’', "'");
    for (let k = 0; k < f.length; k++) at.push(i);
    s += f;
    i += c.length;
  }
  return { s, at };
}
export const fold = (text: string): string => folded(text).s;

export interface Chapter extends Doc { file: string }
export interface Hit { file: string; id: string | null; chapter: string; title: string; extract: [string, string, string] }

/** The sections (and what precedes the first one) that hold every word asked. `id` null: the top of the chapter. */
export function search(chapters: Chapter[], query: string): Hit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const inTitle: Hit[] = [];
  const inText: Hit[] = [];
  for (const c of chapters) {
    const sections = [{ id: null as string | null, title: c.title, text: [] as string[] }];
    for (const b of c.blocks) {
      if (b.kind === 'h2' || b.kind === 'h3') sections.push({ id: b.id, title: plainText(b.text), text: [] });
      else sections.at(-1)!.text.push(...textsOf(b).map(plainText));
    }
    for (const { id, title, text } of sections) {
      const body = text.join(' ');
      const all = fold(`${title} ${body}`);
      if (!words.every((w) => all.includes(w))) continue;
      const { s, at } = folded(body);
      const found = words.map((w) => ({ w, i: s.indexOf(w) })).find((f) => f.i >= 0);
      const start = found ? at[found.i] : 0;
      const end = found ? (at[found.i + found.w.length] ?? body.length) : 0;
      const hit: Hit = { file: c.file, id, chapter: c.title, title, extract: [
        (start > 50 ? '…' : '') + body.slice(Math.max(0, start - 50), start),
        body.slice(start, end),
        body.slice(end, end + 90) + (body.length > end + 90 ? '…' : ''),
      ] };
      (words.every((w) => fold(title).includes(w)) ? inTitle : inText).push(hit);
    }
  }
  return [...inTitle, ...inText];
}
