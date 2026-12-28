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

describe('what takes no focus', () => {
  it('is what a page or the workshop hides', () => {
    expect(coveredBy(false, false, false)).toEqual([]);
    expect(coveredBy(false, true, false)).toEqual(['#act', '#list', '.mid', '#dock']);
    expect(coveredBy(true, true, false)).toContain('#workshop');
    expect(coveredBy(true, false, false)).not.toContain('#workshop');
  });
  it('keeps the list of the « Table » layout, which lies over', () => {
    expect(coveredBy(true, false, true)).not.toContain('#list');
  });
});
