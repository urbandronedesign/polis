/**
 * Lays the document out in pages, in the page that is shown and printed: the preview is the print. Nothing is drawn that
 * does not fit: what overflows a column goes to the next one, a title never stays alone at its foot.
 */

import { esc as plain, glue } from '../context/sheet';
import { sentences } from '../chat/guard';
import { fitScaleOf, type Outline } from './outline';
import { greyed, type DocBlock, type DocModel, type DocPart } from './model';
import type { Settings } from './saved';
import { cssOf, FONTS, PAGE } from './styles';

export interface Assets {
  /** Address of a kept picture; null when this browser no longer has it. */
  picture(sha256: string): string | null;
  /** An address for a drawing. The caller frees them. */
  drawing(svg: string): string;
  outline: Outline | null;
}

/** One thing that goes on a page. `keep`: stays with what follows. `row`: a line of a table that is cut between lines. */
interface Unit { html: string; keep?: true; row?: { table: string; head: string }; land?: { url: string; w: number; h: number; title: string } }

/** « 18 m », « 0 % » and « » » never start a line. */
const esc = (s: string): string => plain(glue(s));
/** Each sentence in its own span: a paragraph is cut between them. */
const spans = (text: string): string => sentences(text).map((s) => `<span>${esc(s)}</span>`).join('');

function unitsOf(b: DocBlock, i: number, assets: Assets, grey: boolean): Unit[] {
  switch (b.kind) {
    case 'heading': return [{ html: `<h3>${esc(b.text)}</h3>`, keep: true }];
    case 'kv': return [{ html: `<div class="kv${b.value.length <= 24 ? ' short' : ''}"><span class="k">${esc(b.label)}</span><span class="v">${esc(b.value)}</span>${b.source ? `<span class="src">${esc(b.source)}</span>` : ''}</div>` }];
    case 'text': return [{ html: `<p>${spans(b.text)}</p>` }];
    case 'small': return [{ html: `<p class="small">${spans(b.text)}</p>` }];
    case 'advice': return [{ html: `<p class="small"><b>${esc(b.text)}</b></p>` }];
    case 'mention': return [{ html: `<p class="mention${/^Brouillon/.test(b.text) ? ' open' : ''}">${esc(b.text)}</p>` }];
    case 'list': return b.items.map((x) => ({ html: `<div class="li">${spans(x)}</div>` }));
    case 'numbered': return b.items.map((x) => ({ html: `<div class="num"><b>${x.n}</b><div>${spans(x.text)}</div></div>` }));
    case 'quote': return [{ html: `<blockquote>${spans(`« ${b.text} »`)}${b.cite ? `<cite>${esc(b.cite)}</cite>` : ''}</blockquote>` }];
    case 'cited': return [{ html: `<p>${b.sentences.map((s) => `<span${s.withheld ? ' class="gone"' : ''}>${esc(s.text)}${s.notes.length ? `<sup>${s.notes.join(', ')}</sup>` : ''} </span>`).join('')}</p>` }];
    case 'table': {
      const cells = (r: string[], tag: string) => r.map((x, k) => (k ? `<${tag}>${esc(x)}</${tag}>` : `<th scope="${tag === 'td' ? 'row' : 'col'}">${esc(x)}</th>`)).join('');
      return b.rows.map((r) => ({ html: `<tr>${cells(r, 'td')}</tr>`, row: { table: `t${i}`, head: `<tr>${cells(b.head, 'th')}</tr>` } }));
    }
    case 'figure': return [{ html: `<div class="figs">${grey ? greyed(b.html) : b.html}</div>` }];
    case 'sheet': return [{ html: '', land: { url: assets.drawing(grey ? greyed(b.svg) : b.svg), w: b.w, h: b.h, title: b.title } }];
    case 'picture': {
      const url = assets.picture(b.sha256);
      return [{ html: `<div class="pic">${url ? `<img src="${plain(url)}" alt="${esc(b.title)}"${grey ? ' style="filter:grayscale(1)"' : ''}>` : '<p class="small">Image absente de cet ordinateur : ajoutez-la de nouveau.</p>'}<div class="cap"><b>${esc(b.title)}</b> ${esc(b.caption)}</div></div>` }];
    }
  }
}
/** Two figures side by side are one thing. */
function joined(blocks: DocBlock[]): DocBlock[] {
  const out: DocBlock[] = [];
  let open = false;
  for (const b of blocks) {
    const last = out.at(-1);
    if (b.kind === 'figure' && open && last?.kind === 'figure') { last.html += b.html; open = false; } else { out.push(b.kind === 'figure' ? { ...b } : b); open = b.kind === 'figure'; }
  }
  return out;
}

function coverHtml(m: DocModel, s: Settings, outline: Outline | null): string {
  const c = m.cover!;
  const fit = outline && fitScaleOf(outline, s.format === 'A4' ? 150 : 260, 92);
  const who = [c.names, c.course, c.date].filter(Boolean);
  return `<div class="in">${c.logo ? `<div class="logo"><img src="${c.logo}" alt=""></div>` : ''}<h1>${esc(c.title)}</h1><p class="place">${esc(m.place)}</p><p class="parcel">Parcelle ${esc(m.parcelId)}</p>
<div class="shape">${fit ? `${fit.svg}<p>Contour de la parcelle au cadastre, 1:${fit.scale}, nord en haut</p>` : ''}</div>
<div class="rule"></div><div class="low"><div class="who">${who.map((x) => `<p>${esc(x)}</p>`).join('')}</div><div class="toc"></div></div></div>`;
}

const make = (doc: Document, html: string): HTMLElement => {
  const t = doc.createElement('template');
  t.innerHTML = html;
  return t.content.firstElementChild as HTMLElement;
};

/** Cuts `node` so that what stays fits: whole sentences first, then words. Returns the rest, or null when nothing can stay. */
function split(node: HTMLElement, fits: () => boolean, hard: boolean): HTMLElement | null {
  const [num, kv] = ['num', 'kv'].map((c) => node.classList.contains(c));
  const textOf = (n: HTMLElement) => (num ? (n.lastElementChild as HTMLElement) : kv ? n.querySelector<HTMLElement>('.v')! : n);
  const inner = textOf(node);
  const rest = node.cloneNode(true) as HTMLElement;
  const into = textOf(rest);
  into.replaceChildren();
  rest.classList.add('cont');
  if (num) rest.firstElementChild!.textContent = '';
  // The source of a fact is under its last line, its name at the head of each piece.
  const source = kv ? node.querySelector('.src') : null;
  source?.remove();
  if (kv && !node.classList.contains('cont')) rest.firstElementChild!.append(' (suite)');
  const back = () => { inner.append(...into.childNodes); if (source) node.append(source); };
  while (inner.childNodes.length > 1 && !fits()) into.prepend(inner.lastChild!);
  if (fits() && into.textContent!.trim()) return rest;
  back();
  if (!hard) return null;
  source?.remove();
  // One sentence longer than a whole column.
  const words = (inner.textContent ?? '').split(/(?<=\s)/);
  const [head, tail] = [node.ownerDocument.createElement('span'), node.ownerDocument.createElement('span')];
  inner.replaceChildren(head);
  let [lo, hi] = [1, words.length];
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    head.textContent = words.slice(0, mid).join('');
    if (fits()) lo = mid; else hi = mid - 1;
  }
  // Only its source is too long: a word goes with it.
  if (source && lo === words.length && lo > 1) lo--;
  head.textContent = words.slice(0, lo).join('');
  tail.textContent = words.slice(lo).join('');
  into.replaceChildren(tail);
  if (!tail.textContent && source) node.append(source);
  return tail.textContent ? rest : null;
}

export interface Laid { pages: number; /** First page of each part, by its id. */ at: Record<string, number> }

/** Fills `doc` (an empty page) with the document. The same page is then printed as it is. */
export async function layOut(doc: Document, m: DocModel, s: Settings, assets: Assets): Promise<Laid> {
  doc.documentElement.lang = 'fr';
  doc.head.replaceChildren();
  const style = doc.createElement('style');
  style.textContent = cssOf(s);
  const title = doc.createElement('title');
  title.textContent = `${m.cover?.title || 'Dossier d’analyse'} ${m.parcelId}`;
  doc.head.append(title, style);
  doc.body.className = `${s.format} ${s.style}`;
  doc.body.replaceChildren();
  await Promise.all(FONTS[s.style].map((f) => doc.fonts.load(f, 'Aé').catch(() => [])));

  const size = PAGE[s.format];
  let col: HTMLElement | null = null;
  let cols: HTMLElement[] = [];
  let now: DocPart | null = null;
  const at: Record<string, number> = {};
  const page = (cls: string) => {
    const p = doc.createElement('section');
    p.className = `pg ${cls}`;
    doc.body.append(p);
    return p;
  };
  const textPage = () => {
    const p = page('txt');
    p.innerHTML = `<div class="run"><span>${esc(m.cover?.title || 'Dossier d’analyse')}</span><span>${esc(m.place)} · ${esc(m.parcelId)}</span></div><div class="cols">${'<div class="col"></div>'.repeat(size.cols)}</div><footer class="foot"><span class="adv"></span><span class="no"></span></footer>`;
    cols = [...p.querySelectorAll<HTMLElement>('.col')];
    col = cols.shift()!;
    return p;
  };
  const next = () => { if (cols.length) col = cols.shift()!; else textPage(); return col!; };
  const over = (c: HTMLElement) => c.scrollHeight > c.clientHeight + 1;
  /** The advice belongs to the page where the rule is read, wherever the text falls. */
  const mark = (c: HTMLElement) => { if (now?.plu) c.closest<HTMLElement>('.pg')!.dataset.plu = ''; };

  /** A table too wide for its column is written smaller, never cut. */
  const narrow = (box: HTMLElement) => {
    const t = box.querySelector('table')!;
    for (let k = 0.74; k > 0.4 && t.offsetWidth > box.clientWidth + 1; k -= 0.04) t.style.fontSize = `${k}em`;
  };

  const put = async (u: Unit): Promise<void> => {
    if (u.land) {
      const p = page('full');
      const name = `f${Math.round(u.land.w)}x${Math.round(u.land.h)}`;
      if (!style.textContent!.includes(`@page ${name}{`)) style.textContent += `@page ${name}{size:${u.land.w}mm ${u.land.h}mm;margin:0}`;
      p.style.cssText = `width:${u.land.w}mm;height:${u.land.h}mm;page:${name}`;
      p.innerHTML = `<img src="${plain(u.land.url)}" alt="${esc(u.land.title)}" style="width:${u.land.w}mm;height:${u.land.h}mm"><footer class="foot"><span class="no"></span></footer>`;
      col = null;
      return;
    }
    if (!col) textPage();
    if (u.row) {
      const last = col!.lastElementChild as HTMLElement | null;
      let box = last?.dataset.table === u.row.table ? last : null;
      const start = () => { const b = make(doc, `<div class="tb" data-table="${u.row!.table}"><table><thead>${u.row!.head}</thead><tbody></tbody></table></div>`); col!.append(b); return b; };
      box ??= start();
      const row = make(doc, `<table><tbody>${u.html}</tbody></table>`).querySelector('tr')!;
      box.querySelector('tbody')!.append(row);
      narrow(box);
      if (over(col!)) {
        row.remove();
        if (!box.querySelector('tbody tr')) box.remove();
        next();
        const more = start();
        more.querySelector('tbody')!.append(row);
        narrow(more);
      }
      return mark(col!);
    }
    let node = make(doc, u.html);
    col!.append(node);
    for (const img of node.querySelectorAll('img')) await img.decode().catch(() => {});
    for (let guard = 0; over(col!) && guard < 60; guard++) {
      const c = col!;
      // With its titles at the most: a new column would hold no more.
      const alone = [...c.children].slice(0, -1).every((x) => x.matches('h2,h3,h2 + .small'));
      const rest = u.keep || !node.matches('p,.li,.num,.kv,blockquote') || node.matches('.mention') ? null : split(node, () => !over(c), alone);
      if (rest) {
        mark(c);
        next().append(rest);
        node = rest;
        continue;
      }
      if (alone) break; // taller than a page and in one piece: shown cut rather than lost
      node.remove();
      const move = [node];
      // Titles go along with what they announce.
      while (c.lastElementChild?.matches('h2,h3,h2 + .small')) { move.unshift(c.lastElementChild as HTMLElement); c.lastElementChild.remove(); }
      if (!c.children.length) { c.append(...move); break; }
      next().append(...move);
    }
    mark(col!);
  };

  const cover = m.cover ? page('cover') : null;
  if (cover) cover.innerHTML = coverHtml(m, s, assets.outline);
  for (const part of m.parts) {
    now = part;
    if (part.id === 'conclusion') col = null; // on a page of its own
    const units = joined(part.blocks).flatMap((b, i) => unitsOf(b, i, assets, s.grey));
    if (part.blocks[0].kind === 'small') units[0].keep = true;
    const head: Unit = { html: `<h2 data-part="${part.id}">${esc(part.title)}</h2>`, keep: true };
    if (units.every((u) => u.land)) {
      const from = doc.body.children.length;
      for (const u of units) await put(u);
      (doc.body.children[from] as HTMLElement).dataset.first = part.id;
    } else for (const u of [head, ...units.map((u) => (u.row ? { ...u, row: { ...u.row, table: `${part.id}-${u.row.table}` } } : u))]) await put(u);
  }
  await Promise.all([...doc.images].map((img) => img.decode().catch(() => {})));

  const pages = [...doc.body.children] as HTMLElement[];
  pages.forEach((p, i) => {
    const no = p.querySelector('.no');
    if (no && s.pageNumbers) no.textContent = String(i + 1);
    if ('plu' in p.dataset) p.querySelector('.adv')!.textContent = m.advice;
    for (const h of p.querySelectorAll<HTMLElement>('[data-part]')) at[h.dataset.part!] ??= i + 1;
    if (p.dataset.first) at[p.dataset.first] ??= i + 1;
  });
  const toc = cover?.querySelector('.toc');
  if (toc) toc.innerHTML = m.parts.filter((p) => at[p.id]).map((p) => `<div><span>${esc(p.title)}</span>${s.pageNumbers ? `<span>${at[p.id]}</span>` : ''}</div>`).join('');
  return { pages: pages.length, at };
}
