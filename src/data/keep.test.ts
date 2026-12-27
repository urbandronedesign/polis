import { PREFIX } from './cache';
import { keep } from './keep';

function storeOf(room: number): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    setItem(k: string, v: string) {
      const used = [...m].reduce((s, [a, b]) => s + (a === k ? 0 : a.length + b.length), 0);
      if (used + k.length + v.length > room) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
  };
}

describe('keep', () => {
  it('gives up cached site data, and nothing else, when storage is full', () => {
    const s = storeOf(200);
    s.setItem('polis.volume.B', 'other drawing');
    s.setItem(`${PREFIX}a`, 'x'.repeat(70));
    s.setItem(`${PREFIX}b`, 'x'.repeat(60));
    expect(keep('polis.volume.A', 'y'.repeat(60), s)).toBe(true);
    expect(s.getItem('polis.volume.A')).toHaveLength(60);
    expect(s.getItem('polis.volume.B')).toBe('other drawing');
    expect(s.getItem(`${PREFIX}a`)).toBeNull();
  });
  it('says so when there is no room at all, and leaves the last save alone', () => {
    const s = storeOf(60);
    s.setItem('polis.volume.A', 'last');
    expect(keep('polis.volume.A', 'y'.repeat(100), s)).toBe(false);
    expect(s.getItem('polis.volume.A')).toBe('last');
  });
});
