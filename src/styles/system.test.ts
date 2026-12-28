/** The design system (design/MASTER.md), held by reading the files. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(f, 'utf8');
const bare = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);

const sources = walk('src');
const sheets = sources.filter((f) => f.endsWith('.css'));
const TOKENS = 'src/styles/tokens.css';

const declared = (css: string) => Object.fromEntries([...css.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const block = (opening: RegExp) => declared(new RegExp(`${opening.source}[^{}]*\\{[^}]*\\}`, 'm').exec(bare(read(TOKENS)))![0]);
const light = block(/^:root,\s*\.paper,/);
const dark = block(/^:root\[data-theme='dark'\]/);
const fixed = block(/^:root(?=\s*\{)/);

const master = read('design/MASTER.md');
/** The rows of MASTER's tables, as cells. */
const rows = master.split('\n').filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
const code = (cell: string) => cell.replace(/`/g, '');

const catalogue = read('design/system/index.html');

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('tokens', () => {
  it('give every colour in both themes', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });
  it('are in MASTER.md with the same value', () => {
    const row = (name: string) => rows.find((r) => code(r[0]) === name);
    for (const name of Object.keys(light)) expect(row(name)?.slice(1, 3).map(code), name).toEqual([dark[name], light[name]]);
    for (const [name, value] of Object.entries(fixed)) expect(code(row(name)?.[1] ?? ''), name).toBe(value);
  });
  it('are all shown by the catalogue', () => {
    // The two fonts and the shadow are named in the page too.
    for (const name of Object.keys({ ...light, ...fixed })) expect(catalogue, name).toContain(name);
  });
});

describe('contrast pairs of MASTER.md', () => {
  const pairs = rows.filter((r) => r.length === 5 && r[0].startsWith('`--') && r[1].startsWith('`--'));
  it('are there', () => { expect(pairs.length).toBeGreaterThan(15); });
  it.each(pairs)('%s on %s', (front, ground, saidDark, saidLight, min) => {
    for (const [theme, said] of [[dark, saidDark], [light, saidLight]] as const) {
      const ratio = contrast(theme[code(front)], theme[code(ground)]);
      expect(ratio).toBeGreaterThanOrEqual(Number(min));
      expect(ratio.toFixed(1)).toBe(said);
    }
  });
  it('are the pairs the catalogue computes', () => {
    const shown = [...catalogue.matchAll(/\['(--[a-z0-9-]+)', '(--[a-z0-9-]+)', ([\d.]+)\]/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`);
    expect(shown.sort()).toEqual(pairs.map((r) => `${code(r[0])} ${code(r[1])} ${r[4]}`).sort());
  });
});

/** `count` per file may not pass the number written here. Lower it when a file is cleaned; never raise it. */
function ratchet(count: (css: string) => number, most: Record<string, number>) {
  const over = sheets.filter((f) => count(bare(read(f))) > (most[f] ?? 0)).map((f) => `${f}: ${count(bare(read(f)))} > ${most[f] ?? 0}`);
  expect(over).toEqual([]);
}
/** Pasted into printed documents, which do not have the tokens (src/report/dossier.ts, src/document/styles.ts). */
const PRINTED = 'src/styles/climate.css';

describe('sizes and spaces', () => {
  /** A line that says why, in a comment beside it, may keep its pixels. */
  const lines = (f: string) => read(f).split(/\r?\n/).filter((l) => !/\/\* (?:units of a drawing|read from afar)/.test(l)).join('\n');
  const screens = sheets.filter((f) => f !== TOKENS && f !== PRINTED);
  it('of text come from the tokens', () => {
    const raw = screens.flatMap((f) => [...bare(lines(f)).matchAll(/(?:font-size:|(?<![-\w])font:)\s*[^;}/]*?[\d.]+px/g)].map((m) => `${f}: ${m[0]}`));
    expect(raw).toEqual([]);
  });
  it('that have a token use it', () => {
    const steps = Object.keys(fixed).flatMap((n) => /^--sp-(\d+)$/.exec(n)?.[1] ?? []).join('|');
    const raw = screens.flatMap((f) => [...bare(read(f)).matchAll(/(?<![-\w])(?:gap|row-gap|column-gap|padding(?:-\w+)*|margin(?:-\w+)*):\s*[^;}]+/g)]
      .filter((m) => new RegExp(`(?<![\\w.-])(?:${steps})px`).test(m[0])).map((m) => `${f}: ${m[0]}`));
    expect(raw).toEqual([]);
  });
});

describe('ratchet', () => {
  it('no new raw colour', () => {
    ratchet((css) => (css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).length, { ...RAW_HEX, [TOKENS]: Infinity });
  });
});

it('every var(--x) a style sheet reads is defined, in a sheet or from TypeScript', () => {
  const defined = new Set(sheets.flatMap((f) => Object.keys(declared(bare(read(f))))));
  const code_ = sources.filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map(read).join('\n');
  for (const m of code_.matchAll(/(--[a-z][a-z0-9-]*)(?=:|['"`])/g)) defined.add(m[1]);
  const lost = sheets.flatMap((f) => [...bare(read(f)).matchAll(/var\((--[a-z0-9-]+)\s*\)/g)].filter((m) => !defined.has(m[1])).map((m) => `${f}: ${m[1]}`));
  expect(lost).toEqual([]);
});

it('the catalogue and MASTER.md link only files that exist', () => {
  const links = [
    ...[...catalogue.matchAll(/(?:href|src)="([^"#]+)(?:#[^"]*)?"/g)].map((m) => join('design/system', m[1])),
    ...[...master.matchAll(/\]\(([^)#]+)\)/g)].map((m) => join(dirname('design/MASTER.md'), m[1])),
  ];
  expect(links.length).toBeGreaterThan(8);
  expect(links.filter((l) => !existsSync(resolve(l)))).toEqual([]);
});

/** 28 December 2026. */
const RAW_HEX: Record<string, number> = {
  'src/analysis/facades/analysis.css': 1,
  'src/analysis/shadewalk/shadewalk.css': 8,
  'src/analysis/whatif/whatif.css': 2,
  'src/chat/attach.css': 1,
  'src/document/document.css': 1,
  'src/fielddata/field.css': 10,
  'src/splat/splat.css': 8,
  'src/styles/app.css': 42,
  'src/styles/climate.css': 24,
  'src/styles/map-layers.css': 48,
  'src/styles/simulation.css': 9,
  'src/volume/transit.css': 1,
};
