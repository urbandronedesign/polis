/** The chapters written so far (design/pages/guide.md). A chapter not written yet is allowed; one in a single language is not. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inline, parse, problems, textsOf, type Span } from './markdown';

const LANGS = ['fr', 'en'] as const;
const names = (lang: string) => {
  const dir = `src/help/guide/${lang}`;
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : [];
};
const read = (lang: string, f: string) => readFileSync(`src/help/guide/${lang}/${f}`, 'utf8');
const headings = (md: string) => parse(md).blocks.flatMap((b) => (b.kind === 'h2' || b.kind === 'h3' ? [`${b.kind} ${b.id}`] : []));
const links = (spans: Span[]): string[] => spans.flatMap((s) => (s.t === 'link' ? [s.href] : 'spans' in s ? links(s.spans) : []));
/** `02-site.md` → `site`: what its ids start with. */
const prefix = (f: string) => f.replace(/^\d+-/, '').replace(/\.md$/, '');

describe('the guide', () => {
  it('has the same files in both languages', () => {
    expect(names('en')).toEqual(names('fr'));
  });

  const both = names('fr').filter((f) => names('en').includes(f));
  it('has the same ids, in the same order, in both', () => {
    for (const f of both) expect(headings(read('en', f)), f).toEqual(headings(read('fr', f)));
  });

  it.each(LANGS)('has unique ids with the prefix of their chapter (%s)', (lang) => {
    const ids = names(lang).flatMap((f) => headings(read(lang, f)).map((h) => ({ f, id: h.slice(3) })));
    expect(ids.filter((x) => !x.id.startsWith(`${prefix(x.f)}-`)).map((x) => `${x.f}: ${x.id}`)).toEqual([]);
    expect(ids.map((x) => x.id).filter((id, i, all) => all.indexOf(id) !== i)).toEqual([]);
  });

  it.each(LANGS)('uses only the Markdown of the page (%s)', (lang) => {
    expect(names(lang).flatMap((f) => problems(read(lang, f)).map((p) => `${f} ${p}`))).toEqual([]);
  });

  it.each(LANGS)('links to sections that exist (%s)', (lang) => {
    const files = names(lang);
    const ids = new Set(files.flatMap((f) => headings(read(lang, f)).map((h) => h.slice(3))));
    const written = files.map(prefix);
    const unwritten = ['start', 'site', 'rules', 'maps', 'field', 'brief', 'volume', 'write', 'sources', 'methods', 'connectors', 'help'].filter((p) => !written.includes(p));
    const broken = files.flatMap((f) => parse(read(lang, f)).blocks.flatMap(textsOf).flatMap((t) => links(inline(t)))
      .filter((h) => h.startsWith('#') && !ids.has(h.slice(1)) && !unwritten.includes(h.slice(1).split('-')[0]))
      .map((h) => `${f}: ${h}`));
    expect(broken).toEqual([]);
  });
});
