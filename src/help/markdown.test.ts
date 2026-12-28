import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cells, fold, inline, parse, problems, render, search } from './markdown';

const FIXTURE = `# Titre

Avant la première section,
sur deux lignes.

## Le soleil {#x-sun}

- un **mot**
  qui continue
- deux

1. premier
2. second

| A | B |
|---|---|
| \`a|b\` | c \\| d |

> Une note.

### Détail {#x-more}

Voir [ici](#x-sun) et [là](https://example.org/a_(b)).
`;

describe('reading', () => {
  it('gives the blocks of the contract', () => {
    const doc = parse(FIXTURE.replace(/\n/g, '\r\n'));
    expect(doc.title).toBe('Titre');
    expect(doc.blocks.map((b) => b.kind)).toEqual(['p', 'h2', 'ul', 'ol', 'table', 'note', 'h3', 'p']);
    expect(doc.blocks[0]).toEqual({ kind: 'p', text: 'Avant la première section, sur deux lignes.' });
    expect(doc.blocks[2]).toEqual({ kind: 'ul', items: ['un **mot** qui continue', 'deux'] });
    expect(doc.blocks[4]).toEqual({ kind: 'table', head: ['A', 'B'], rows: [['`a|b`', 'c | d']] });
    expect(problems(FIXTURE)).toEqual([]);
  });
  it('keeps empty cells', () => { expect(cells('| a |  | c |')).toEqual(['a', '', 'c']); });
  it('links only https and #id', () => {
    for (const href of ['javascript:alert(1)', 'http://a.fr', 'data:text/html,x', 'file:///c']) {
      expect(inline(`[mot](${href})`), href).toEqual([{ t: 'text', text: 'mot' }]);
    }
    expect(inline('[mot](https://a.fr)')[0].t).toBe('link');
  });
  it('names what is outside the contract', () => {
    for (const bad of ['<b>x</b>', '![a](https://a.fr/i.png)', '  - nested', '#### deep {#a}', '## no id', '```', '*italic*', '[a](http://a.fr)', '| a | b |\n|---|---|\n| c |']) {
      expect(problems(`# T\n\n${bad}`), bad).not.toEqual([]);
    }
  });
});

describe('search', () => {
  const chapters = [{ file: '01-x', ...parse(FIXTURE) }];
  it('ignores accents and case', () => {
    expect(fold('Été, Œuvre')).toBe('ete, oeuvre');
    const hits = search(chapters, 'DETAIL');
    expect(hits.map((h) => h.id)).toEqual(['x-more']);
    expect(search(chapters, 'premiere')[0]).toMatchObject({ id: null, extract: ['Avant la ', 'première', ' section, sur deux lignes.'] });
  });
  it('wants every word in one section', () => {
    expect(search(chapters, 'note soleil').map((h) => h.id)).toEqual(['x-sun']);
    expect(search(chapters, 'note premiere')).toEqual([]);
    expect(search(chapters, '  ')).toEqual([]);
  });
});

describe('render', () => {
  /** Enough of a document for `el`: there is no DOM in the tests. */
  class Fake {
    children: (Fake | string)[] = [];
    attrs: Record<string, string> = {};
    className = '';
    constructor(readonly tag: string, readonly words = '') {}
    setAttribute(k: string, v: string) { this.attrs[k] = v; }
    addEventListener() {}
    append(...c: Fake[]) { this.children.push(...c); }
  }
  beforeAll(() => {
    vi.stubGlobal('Node', Fake);
    vi.stubGlobal('document', { createElement: (t: string) => new Fake(t), createTextNode: (s: string) => new Fake('#text', s) });
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  const all = (n: Fake): Fake[] => [n, ...(n.children as Fake[]).flatMap(all)];

  it('builds nodes, with markup kept as words', () => {
    const made = render(parse('# T\n\n## S {#x-s}\n\n<img src=x> [a](https://a.fr) [b](#x-s)').blocks) as unknown as Fake[];
    const nodes = made.flatMap(all);
    expect(made[0].attrs).toMatchObject({ id: 'gd-x-s', 'data-id': 'x-s' });
    expect(nodes.some((n) => n.tag === 'img')).toBe(false);
    expect(nodes.some((n) => n.words.includes('<img src=x>'))).toBe(true);
    const [out, within] = nodes.filter((n) => n.tag === 'a');
    expect(out.attrs).toEqual({ href: 'https://a.fr', target: '_blank', rel: 'noopener noreferrer' });
    expect(within.attrs).toEqual({ href: '#x-s' });
  });
});

it('keeps French signs and thousands with their word', async () => {
  const { bound } = await import('./markdown');
  expect(bound('Ouvrez « Autres… » : 200 000 images, le 28 2026')).toBe('Ouvrez «\u00a0Autres…\u00a0»\u00a0: 200\u00a0000 images, le 28 2026');
});
