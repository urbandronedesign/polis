import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { holdTouch } from './table';

describe('large targets in the table mode', () => {
  const page = (input?: string) => ({ dataset: (input ? { input } : {}) as Record<string, string | undefined> });
  it('are on, and leaving puts back what was there', () => {
    for (const was of [undefined, 'touch']) {
      const root = page(was);
      const hold = holdTouch(root);
      expect(root.dataset.input).toBe('touch');
      hold.release();
      expect(root.dataset.input).toBe(was);
    }
  });
  it('stay when the mouse takes them back, and leaving then gives the mouse its page', () => {
    const root = page('touch');
    const hold = holdTouch(root);
    delete root.dataset.input;
    hold.keep();
    expect(root.dataset.input).toBe('touch');
    hold.release();
    expect(root.dataset.input).toBeUndefined();
  });
  it('are kept after leaving for a finger', () => {
    const root = page();
    const hold = holdTouch(root);
    hold.used('touch');
    hold.release();
    expect(root.dataset.input).toBe('touch');
  });
});

it('moves nothing: the table style sheet only sets the size of the text', () => {
  const css = readFileSync('src/styles/table.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const set = [...css.matchAll(/\{([^}]*)\}/g)].flatMap((m) => m[1].split(';')).map((d) => d.split(':')[0].trim()).filter(Boolean);
  expect(new Set(set)).toEqual(new Set(['font-size']));
});
