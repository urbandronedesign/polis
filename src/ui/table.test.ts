import { describe, expect, it } from 'vitest';
import { holdTouch, pressPanel } from './table';

describe('« Panneau ici »', () => {
  it('brings the panel to the edge that asks, and hides it when asked again there', () => {
    expect(pressPanel({ side: 'near', open: true }, 'far')).toEqual({ side: 'far', open: true });
    expect(pressPanel({ side: 'far', open: true }, 'far')).toEqual({ side: 'far', open: false });
    expect(pressPanel({ side: 'far', open: false }, 'near')).toEqual({ side: 'near', open: true });
  });
});

describe('large targets in the table layout', () => {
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
