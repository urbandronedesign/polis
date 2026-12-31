import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alongTools, nextRegion } from './keys';
import { coveredBy } from './page';

describe('the frame by the keyboard', () => {
  it('goes round the regions both ways', () => {
    expect(nextRegion(6, -1, false)).toBe(0);
    expect(nextRegion(6, -1, true)).toBe(5);
    expect(nextRegion(6, 5, false)).toBe(0);
    expect(nextRegion(6, 0, true)).toBe(5);
  });
  it('moves along a toolbar and leaves other keys alone', () => {
    expect(alongTools('ArrowRight', 2, 3)).toBe(0);
    expect(alongTools('ArrowLeft', 0, 3)).toBe(2);
    expect(alongTools('End', 0, 3)).toBe(2);
    expect(alongTools('ArrowUp', 1, 3)).toBeNull();
    expect(alongTools('ArrowRight', -1, 3)).toBeNull();
  });
});

it('Alt and a figure reach every step', () => {
  const [page, shell] = ['../../index.html', './shell.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8'));
  const steps = page.match(/class="rail-step"/g)!.length;
  expect(shell).toContain(`/^Digit[1-${steps}]$/`);
});

describe('what takes no focus', () => {
  it('is what a page or the workshop hides', () => {
    expect(coveredBy(false, false)).toEqual([]);
    expect(coveredBy(false, true)).toEqual(['#act', '#list', '.mid', '#dock']);
    expect(coveredBy(true, true)).toContain('#workshop');
    expect(coveredBy(true, false)).not.toContain('#workshop');
  });
});
