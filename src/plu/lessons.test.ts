import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { figures } from '../chat/guard';
import { readBeside } from '../skills/build';
import { NOTED, readingNotes } from './readingNotes';

/** skills/lire-un-plu/lectures.md: every misreading that was fixed is held by a test with the real words. */
const rows = (readBeside('lire-un-plu', 'lectures.md') ?? '').split(/\r?\n/).filter((l) => /^\| \d{4}-/.test(l)).map((l) => l.slice(1, -1).split('|').map((c) => c.trim()));
const src = new URL('../', import.meta.url);
const tests = ['plu', 'kb', 'data'].flatMap((d) => readdirSync(new URL(`${d}/`, src)).filter((f) => f.endsWith('.test.ts') && f !== 'lessons.test.ts').map((f) => readFileSync(new URL(`${d}/${f}`, src), 'utf8')));

describe('misreadings of a règlement (skills/lire-un-plu/lectures.md)', () => {
  it('each names a test that exists', () => {
    expect(rows.length).toBeGreaterThan(10);
    for (const r of rows) {
      const name = /^`(.+)`$/.exec(r[5])?.[1] ?? '';
      expect(tests.some((t) => t.includes(`'${name}'`)), `« ${name} »`).toBe(true);
    }
  });
  it('each is complete, and says whether a person has read it', () => {
    for (const r of rows) {
      expect(r, r.join('|')).toHaveLength(7);
      expect(r.every(Boolean), r.join('|')).toBe(true);
      expect(r[6]).toMatch(/^(?:à relire|acceptée le \d{4}-\d{2}-\d{2})$/);
    }
  });
});

describe('reading notes', () => {
  it('are a method: short, said to be no rule, and without any figure to repeat', () => {
    for (const p of NOTED) {
      const n = readingNotes(p)!;
      expect(n).toMatch(/^Méthode de lecture, pas une règle/);
      expect(n.length, p).toBeLessThan(720);
      expect(figures(n).filter((f) => f.unit), p).toEqual([]);
    }
    expect(readingNotes('DU_00000')).toBeNull();
    expect(readingNotes(undefined)).toBeNull();
  });
});
